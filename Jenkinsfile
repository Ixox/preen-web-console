pipeline {
    agent any
    environment {
        /*
         * Change HOME, because default is usually root dir, and
         * Jenkins user may not have write permissions in that dir.
         */
        HOME = "${WORKSPACE}"
        NEXUS_HOST = "192.168.2.204:8889"
        IMAGE_NAME = "ixox/preen-web-console"
        GIT_URL = "https://github.com/Ixox/preen-web-console.git"
        // Manage Jenkins -> Credentials -> System -> Global credentials -> ID
        GIT_CREDENTIALS = "github-xavier"
        DEPLOY_USER = "xavier"
        DEPLOY_HOST = "192.168.1.4"
        DEPLOY_DIR = "preen-web-console"
    }
    stages {
        stage('Cloning repo') {
            steps {
                script {
                    sh 'echo "--- cloning github repo ---"'
                    git branch: 'main', url: "${GIT_URL}", credentialsId: "${GIT_CREDENTIALS}"
                    def commitHash = sh(script: 'git rev-parse HEAD', returnStdout: true).trim()
                    def commitUrl = "${GIT_URL.replace('.git', '')}/commit/${commitHash}"

                    env.COMMIT_HASH = commitHash
                    env.COMMIT_URL = commitUrl

                    // Add a badge (requires Badge plugin)
                    try {
                        addInfoBadge(text: "git commit", link: commitUrl)
                    } catch (Exception e) {
                        echo "Badge plugin not available: ${e.message}"
                    }

                    echo "Commit Hash: ${commitHash}"
                    echo "Commit URL: ${commitUrl}"
                }
            }
        }
        stage('Run Tests') {
            steps {
                script {
                    sh 'echo "--- Running frontend tests ---"'
                    // The builder stage already has node_modules installed.
                    def testImage = docker.build("${IMAGE_NAME}-test:latest", "--target builder .")
                    sh "docker run --rm ${IMAGE_NAME}-test:latest npm test"
                }
            }
        }
        stage('Docker build') {
            steps {
                script {
                    sh 'echo "--- Docker build ---"'
                    // The new version is simply the Jenkins build number
                    def newVersion = "0." + env.BUILD_NUMBER

                    // The build number is baked into the bundle for the footer.
                    docker.build(IMAGE_NAME, "--build-arg BUILD_NUMBER=${env.BUILD_NUMBER} .")

                    // Tag with the build number
                    sh "docker tag ${IMAGE_NAME}:latest ${NEXUS_HOST}/${IMAGE_NAME}:${newVersion}"

                    // Login and push
                    docker.withRegistry("http://${NEXUS_HOST}", 'nexus-credentials') {
                        sh "docker push ${NEXUS_HOST}/${IMAGE_NAME}:${newVersion}"
                    }
                }
            }
        }
        stage('Deploy to preen-web-console') {
            agent none
            steps {
                script {
                    def newVersion = "0." + env.BUILD_NUMBER

                    echo "Connecting to ${DEPLOY_USER}@${DEPLOY_HOST}"

                    // Replace XXX with the new version in docker-compose.yaml
                    sh "sed -i 's/XXX/${newVersion}/g' docker-compose.yaml"

                    sshagent(['kcg-credentials']) {
                        // First deploy: the target folder does not exist yet.
                        // `bin/` is bind-mounted and must exist beforehand,
                        // otherwise Docker creates it owned by root.
                        sh "ssh -o StrictHostKeyChecking=no ${DEPLOY_USER}@${DEPLOY_HOST} 'mkdir -p ~/${DEPLOY_DIR}/bin ~/${DEPLOY_DIR}/news ~/${DEPLOY_DIR}/banks ~/${DEPLOY_DIR}/firmware ~/${DEPLOY_DIR}/dx7 ~/${DEPLOY_DIR}/scala'"
                        sh "scp -o StrictHostKeyChecking=no docker-compose.yaml ${DEPLOY_USER}@${DEPLOY_HOST}:./${DEPLOY_DIR}/"
                        sh """
                            ssh -o StrictHostKeyChecking=no ${DEPLOY_USER}@${DEPLOY_HOST} << END
cd ${DEPLOY_DIR}
docker compose up -d
END
                        """
                    }
                    echo "Deployment tasks complete."
                }
            }
        }
    }
}