# Docker deployment

How **preen-web-console** is built, published and deployed. It follows the same
pattern as [`kid-car-go`](https://gitlab.ox.fr/xavier/kid-car-go): Jenkins builds
a Docker image, pushes it to the local Nexus registry, and the production host
pulls it with `docker compose`.

- Image: `ixox/preen-web-console`, version `0.<jenkins-build-number>`
- Registry: `192.168.2.204:8889`
- Production host: `192.168.1.4`, user `xavier`, folder `~/preen-web-console`
- Public port on the host: **5173** → container port **80**
- TLS: terminated by the nginx running on the host, not by this container

---

## 1. Files

| File | Role |
|---|---|
| [`Dockerfile`](../Dockerfile) | Two stages: `node:22-alpine` runs `npm ci` + `npm run build`; `nginx:1.27-alpine` serves `dist/` on port 80. |
| [`deploy/nginx.conf`](../deploy/nginx.conf) | Container nginx: SPA fallback, gzip, long cache on `/assets/`, no-cache on `index.html`. |
| [`.dockerignore`](../.dockerignore) | Keeps `node_modules`, `dist`, `.git`, `coverage` and editor dirs out of the build context. |
| [`docker-compose.yaml`](../docker-compose.yaml) | One service: the image with the `XXX` version placeholder, `restart: always`, `5173:80`, and `./bin` bind-mounted read-only. |
| [`Jenkinsfile`](../Jenkinsfile) | Clone → test → build/tag/push → deploy over SSH. |

The application is a **static SPA**: there is no backend, no database and no
external API: everything it needs is the USB console. The single mount is the
`bin/` folder holding the firmware images offered by the flash modal (see §5.1).

`bin/` is **not in git** — it holds ~1.2 MB per firmware version, and the flash
modals list it at runtime (`fetch('bin/')` against the nginx `autoindex_format
json` listing) instead of at build time. Dropping a new `.bin` there is enough;
nothing is rebuilt or redeployed. Names must be `p3_<major>_<minor>[letter].bin` for
firmware, `p3_boot_<major>_<minor>[letter].bin` for bootloaders. The optional
letter marks a revision: 1.99 < 1.99b < 1.99c < 1.100.

---

## 2. Build

```sh
docker build -t preen-web-console:local .
```

What happens:

1. `npm ci` using the committed `package-lock.json`.
2. `npm run build` (`tsc -b && vite build`) → `dist/`.
3. The `dist/` tree is copied into an `nginx:alpine` image, plus an empty
   `/usr/share/nginx/html/bin` placeholder. Firmware images are **never** baked
   into the image: `.dockerignore` excludes `bin/`, and the container gets the
   folder from the host through the bind mount.

Local test run:

```sh
docker run --rm -p 8080:80 preen-web-console:local   # http://localhost:8080
```

Image size is about 49 MB.

---

## 3. Container nginx

[`deploy/nginx.conf`](../deploy/nginx.conf) is copied to
`/etc/nginx/conf.d/default.conf`:

- `try_files $uri $uri/ /index.html` — deep links work even though the app has no
  client-side router.
- `/assets/` (Vite's content-hashed files) — `expires 1y`, `Cache-Control: public, immutable`.
- `/bin/` — JSON directory listing (`autoindex_format json`) so the flash modal
  discovers the firmware images at runtime, plus the images themselves with the
  same one-year cache.
- `/index.html` — `Cache-Control: no-cache`, so a new deploy is picked up at once.
- gzip for text, CSS, JS, JSON and SVG.

---

## 4. Jenkins pipeline

[`Jenkinsfile`](../Jenkinsfile), stages:

1. **Cloning repo** — `git branch: 'main', url: 'https://github.com/Ixox/preen-web-console.git'`
   with the credential stored in `GIT_CREDENTIALS`.
2. **Run Tests** — builds the `--target builder` stage and runs
   `docker run --rm … npm test` (Vitest, ~2 s). `npm run lint` is deliberately
   not run: the repo has pre-existing lint errors in unrelated files.
3. **Docker build** — `docker.build("ixox/preen-web-console")`, tag
   `${NEXUS_HOST}/ixox/preen-web-console:0.${BUILD_NUMBER}`, push with the
   `nexus-credentials` credential.
4. **Deploy** — `sed` the version into `docker-compose.yaml`, then over SSH as
   `xavier@192.168.1.4` with the `kcg-credentials` key:
   `mkdir -p ~/preen-web-console`, `scp` the compose file, `cd` and
   `docker compose up -d`.

Jenkins environment values live in the `environment` block at the top of the
Jenkinsfile: `NEXUS_HOST`, `IMAGE_NAME`, `GIT_URL`, `GIT_CREDENTIALS`,
`DEPLOY_USER`, `DEPLOY_HOST`, `DEPLOY_DIR`.

### Credential IDs

`GIT_CREDENTIALS` must match the ID in Jenkins:
*Manage Jenkins → Credentials → System → Global credentials (unrestricted)* —
the table has an `ID` column. The kcg job uses `gitlab-xavier`; for GitHub, use
the ID of the existing GitHub credential (e.g. `github-xavier`).

---

## 5. Production host layout

```
~/preen-web-console/
├── docker-compose.yaml   # version placeholders already replaced by Jenkins
└── bin/                  # firmware images, bind-mounted into the container
    ├── p3_1_99.bin
    └── ...
```

Sibling of kcg's `~/kcg-prod`. `docker compose up -d` pulls the new tag (the tag
changes on every build, so the pull actually happens) and recreates the
container.

Current [`docker-compose.yaml`](../docker-compose.yaml):

```yaml
services:
  web:
    image: 192.168.2.204:8889/ixox/preen-web-console:XXX
    restart: always
    ports:
      - "5173:80"
    volumes:
      - ./bin:/usr/share/nginx/html/bin:ro
      - ./news:/usr/share/nginx/html/news:ro
      - ./banks:/usr/share/nginx/html/banks:ro
      - ./firmware:/usr/share/nginx/html/firmware:ro
      - ./dx7:/usr/share/nginx/html/dx7:ro
      - ./scala:/usr/share/nginx/html/scala:ro
```

If the host nginx runs directly on the machine (not in a container), the port
can be tightened to `"127.0.0.1:5173:80"` so the app is only reachable through
the proxy.

### 5.1 Firmware images (`bin/`)

All three firmware dialogs use the images in `bin/`, so updating them does not
need a new image or a new Jenkins build:

- *Flash firmware* (console) and *DFU bootloader flash* (hamburger menu) offer a
  file picked from the computer and the newest image already on the server,
  shown as **Firmware x.yy** / **Bootloader x.yy**.
- *Upgrade V1 to V2* (hamburger menu) flashes, over DFU, the newest bootloader
  plus the newest **`p3_<major>_<minor>[letter]_small.bin`** — a minimal firmware that fits in flash bank 1
  (the full image would cross `0x08100000`, which the ROM DFU of some H743
  revisions cannot write). The console then flashes the real firmware over the
  SD card. `bin/` must therefore contain a `_small` image as well.

They read `~/preen-web-console/bin/`:

```sh
scp p3_1_100.bin p3_boot_1_11.bin p3_1_100_small.bin \
  xavier@192.168.1.4:~/preen-web-console/bin/
```

`p3_<major>_<minor>[letter].bin` feeds the firmware button, `p3_boot_<major>_<minor>[letter].bin`
the bootloader button; the highest version of each kind wins.

Reloading the page is enough. The container sees the folder through the
read-only bind mount; nginx serves both the JSON listing (`location = /bin/`,
`autoindex_format json`) and the files (`location /bin/`, cached one year since
the names are versioned).

Jenkins pre-creates `~/preen-web-console/bin` before `docker compose up -d`:
Docker would otherwise create a missing bind source itself, owned by `root`,
and the `scp` above would fail with *permission denied*.

The image itself contains no firmware: `.dockerignore` keeps `bin/` out of the
build context, and the folder only exists inside the container because of the
mount. `vite dev` and `vite preview` serve the local `bin/` directly, so the
button behaves the same outside Docker.

### 5.2 Release announcements (`news/`)

The console prints the three newest announcements on load and lists the older
ones under the log, where a click prints them too. They are plain Markdown
files named `announce_DD_MM_YYYY.md` (`_2`, `_3`… for more on the same day),
read from `~/preen-web-console/news/` through a read-only bind mount — adding
one needs no rebuild.

`utils/add_announce.sh` opens `vi` and saves what you wrote as today's note.

`utils/sync_news.sh` uploads the local `news/` folder: it lists every local note
as new, changed or already there, asks for confirmation, then copies only those
files (mtimes preserved) with `rsync` over the ssh connection whose password is
asked once:

```sh
./utils/sync_news.sh                 # new and changed notes only
./utils/sync_news.sh --dry-run       # show the list, upload nothing
./utils/sync_news.sh --all           # every local note, even unchanged ones
./utils/sync_news.sh --delete        # also remove host-only notes (asks twice)
```

A single note can still be copied by hand:

```sh
scp news/announce_12_12_2026.md xavier@192.168.1.4:~/preen-web-console/news/
```

`news/` is not in git (like `bin/`) and is excluded from the Docker build
context. Jenkins creates the folder before `docker compose up -d` so Docker
does not create it owned by `root`.

### 5.3 SD card libraries (`banks/`, `firmware/`, `dx7/`, `scala/`)

The **Banks** section of the SD card tab shows the `.bnk` files of
`~/preen-web-console/banks/` in a *Library* pane, to copy them to the card.
Same read-only bind mount as `bin/`: adding a bank needs no rebuild, reloading
the page is enough. Without any bank, the pane is not shown.

Names must be 8.3 (8 characters max, no space): the card cannot hold longer
ones, so they are left out of the list.

A text file with the same base name describes a bank: the first line of
`PADS.txt` is shown next to `PADS.BNK`, all of it in the tooltip. When it
starts with an engine name and a colon (`PFM3: 64 patches`, `909: …`,
`JT8000: …`, `preenWave: …`), the row gets the logo of that engine.

```sh
scp PADS.BNK PADS.txt xavier@192.168.1.4:~/preen-web-console/banks/
```

The **Firmware**, **DX7 Sysex** and **Scala** sections work the same way, with
the `.bin` files of `firmware/`, the `.syx` files of `dx7/` and the `.scl` files
of `scala/`, without notes. `firmware/` is separate from `bin/`, which feeds the
flash dialogs: only the images meant to be copied to the card go there.

```sh
scp firmware/*.bin xavier@192.168.1.4:~/preen-web-console/firmware/
scp dx7/*.SYX xavier@192.168.1.4:~/preen-web-console/dx7/
scp scala/*.SCL xavier@192.168.1.4:~/preen-web-console/scala/
```

These folders are not in git and are excluded from the Docker build context.
Jenkins creates them before `docker compose up -d`.

### 5.4 Uploading all the folders

`utils/sync_all.sh` goes through `news/`, `firmware/`, `banks/`, `scala/` and
`dx7/`. For each folder it lists the new and changed files, then asks `y`
(upload), `n` (next folder) or `q` (quit). The password is asked once, and
nothing is ever deleted on the host. `bin/` is not included.

```sh
./utils/sync_all.sh
./utils/sync_all.sh --dry-run       # show the lists, upload nothing
```

---

## 6. Host nginx (TLS + reverse proxy)

The container speaks plain HTTP; the host nginx terminates TLS:

```nginx
server {
    listen 443 ssl;
    server_name preen.ixox.fr;              # your hostname

    ssl_certificate     /etc/letsencrypt/live/preen.ixox.fr/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/preen.ixox.fr/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:5173;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Add the matching `listen 80` server that redirects to HTTPS, and reload nginx
(`nginx -t && systemctl reload nginx`).

**HTTPS is mandatory, not cosmetic.** WebSerial (the Preenfm3 console, the SD
card tab) and WebMIDI only exist in a secure context — over plain HTTP the
device menus never connect.

---

## 7. Updating the deployment

### 7.1 Through Jenkins (normal path)

1. Merge to `main` on GitHub.
2. Jenkins builds `0.<N>`, pushes the image to Nexus, and updates the host.
3. `docker compose up -d` pulls the new tag; the old container is replaced.
4. The hashed asset files change with the build, and `index.html` is served
   `no-cache`, so browsers pick up the new version on the next load.

### 7.2 Manually, from the production host

If you prefer to deploy by hand, disable the *Deploy to preen-web-console*
stage in the Jenkinsfile (`when { expression { false } }`) so Jenkins stops
after the push, then run the last step yourself:

```sh
ssh xavier@192.168.1.4
cd ~/preen-web-console

# set the tag Jenkins just pushed, e.g.
#   image: 192.168.2.204:8889/ixox/preen-web-console:0.<N>
nano docker-compose.yaml

docker compose up -d      # pulls the new tag, recreates the container
docker compose ps         # check it is running
docker image prune -f     # optional, drops the previous image
```

`docker compose up -d` already pulls when the tag is not present on the host,
and the tag changes on every build, so it always pulls. An explicit
`docker compose pull` is only needed with a mutable `latest` tag.

Rollback is the same command with the previous tag in the compose file.

---

## 8. Image retention (Nexus)

Every build pushes a new immutable tag (`0.<N>`), so the registry grows by one
~49 MB image per build — the same design as kcg. Keep it bounded with a cleanup
policy on the hosted docker repository in Nexus:

*Repository → docker hosted → Cleanup policies* → e.g. "keep the last 10
components, delete anything older than 30 days", then attach the policy to the
repository.

This keeps traceability and rollback (`0.57` → `0.56` is a one-line edit in the
compose file) while old builds are pruned automatically. The alternative — a
single mutable `latest` tag — keeps only one artifact but loses rollback, and
requires `docker compose pull` before every `up -d`.

---

## 9. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `permission denied … /var/run/docker.sock` | User not in the `docker` group, or the shell predates the change: re-login, or `newgrp docker -c '<command>'`. |
| `Error response from daemon: pull access denied` | The tag in `docker-compose.yaml` is wrong, or the host cannot reach `192.168.2.204:8889`. |
| Page loads but the console never connects | Served over plain HTTP (no secure context), or the browser is not Chromium-based. Check the address bar shows `https://`. |
| `404` on a deep link | `deploy/nginx.conf` was not copied, or `try_files` was edited out. |
| Old version still served | `Cache-Control` on `index.html` lost, or the reverse proxy caches HTML. |
| Jenkins clone fails | `GIT_CREDENTIALS` does not match a credential ID, or the repo is private and the credential lacks access. |
| No **Firmware x.yy** / **Bootloader x.yy** button in a flash modal | `~/preen-web-console/bin` is empty, not mounted, or holds no file named `p3_<major>_<minor>[letter].bin` / `p3_boot_<major>_<minor>[letter].bin`. Check `curl https://<host>/bin/` returns a JSON listing. |
| No news in the console | `~/preen-web-console/news` is empty or not mounted, or the files are not named `announce_DD_MM_YYYY.md`. Check `curl https://<host>/news/` returns a JSON listing. |
| No **Library** pane in a section of the SD card tab | Its folder (`banks`, `firmware`, `dx7` or `scala` in `~/preen-web-console`) is empty or not mounted, or no file has an 8.3 name with the right extension. Check `curl https://<host>/banks/` returns a JSON listing. |
| *Upgrade V1 to V2* says images are missing | A `p3_*_small.bin` or a `p3_boot_*.bin` is absent from `~/preen-web-console/bin`. The `Go !` button stays disabled until both are there. |
| `permission denied` when copying a firmware to `bin/` | The folder was created by Docker as `root`; recreate it: `sudo rm -rf ~/preen-web-console/bin && mkdir ~/preen-web-console/bin`, then `docker compose up -d`. |
