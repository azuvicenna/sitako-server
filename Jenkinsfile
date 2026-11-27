pipeline {
    agent any

    parameters {
        choice(
            name: 'DEPLOY_TARGET',
            choices: ['linux-server', 'local'],
            description: 'Target deployment: Server Linux (SSH) atau Local (Docker/Minikube lokal)'
        )

        choice(
            name: 'DEPLOY_MODE',
            choices: ['docker-standalone', 'docker-multi-replica', 'minikube'],
            description: 'Pilih mode deployment: Standalone, Multi-Replica, atau Minikube'
        )

        string(
            name: 'REPLICA_COUNT',
            defaultValue: '2',
            description: 'Jumlah replika backend app (berlaku untuk docker-multi-replica)'
        )

        booleanParam(
            name: 'RUN_MIGRATION',
            defaultValue: true,
            description: 'Jalankan migrasi database otomatis saat deploy'
        )
    }

    environment {
        APP_NAME = 'sitako-server'
        REGISTRY_IMAGE = "neibreen/sitako-server"
        IMAGE_TAG = "${REGISTRY_IMAGE}:${BUILD_NUMBER}"
        IMAGE_LATEST = "${REGISTRY_IMAGE}:latest"

        // Konfigurasi SSH Server Linux (sesuaikan dengan server target atau override di Jenkins)
        SERVER_USER = 'ubuntu'
        SERVER_HOST = 'your-linux-server-ip'
        SERVER_PORT = '22'
        SERVER_APP_DIR = '/opt/sitako-server'
    }

    options {
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '10'))
        timeout(time: 20, unit: 'MINUTES')
        timestamps()
    }

    stages {
        stage('Verify Server Connection') {
            when {
                expression { params.DEPLOY_TARGET == 'linux-server' }
            }
            steps {
                script {
                    withCredentials([sshUserPrivateKey(credentialsId: 'linux-server-ssh-key', keyFileVariable: 'SSH_KEY')]) {
                        if (isUnix()) {
                            sh '''
                                set -e
                                chmod 600 "$SSH_KEY"
                                ssh -i "$SSH_KEY" -p "$SERVER_PORT" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR "${SERVER_USER}@${SERVER_HOST}" "echo 'Koneksi SSH ke server Linux berhasil.'"
                            '''
                        } else {
                            powershell '''
                                $ErrorActionPreference = 'Stop'
                                $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
                                icacls "$env:SSH_KEY" /inheritance:r | Out-Null
                                icacls "$env:SSH_KEY" /grant:r "${currentUser}:F" | Out-Null
                                & ssh -p $env:SERVER_PORT -i $env:SSH_KEY -o StrictHostKeyChecking=no -o UserKnownHostsFile=NUL -o LogLevel=ERROR "$($env:SERVER_USER)@$($env:SERVER_HOST)" "echo 'Koneksi SSH ke server Linux berhasil.'"
                                if ($LASTEXITCODE -ne 0) { throw "Koneksi SSH ke server Linux gagal." }
                            '''
                        }
                    }
                }
            }
        }

        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Install Dependencies') {
            steps {
                script {
                    runLocal('npm ci')
                }
            }
        }

        stage('Lint') {
            steps {
                script {
                    runLocal('npm run lint --if-present')
                }
            }
        }

        stage('Test') {
            steps {
                script {
                    runLocal('''
                        npm run test:unit --if-present
                        npm run test:feature --if-present
                    ''')
                }
            }
        }

        stage('Build') {
            steps {
                script {
                    runLocal('npm run build')
                }
            }
        }

        stage('Docker Build & Push') {
            steps {
                script {
                    if (params.DEPLOY_TARGET == 'linux-server') {
                        withCredentials([dockerCredentials()]) {
                            if (isUnix()) {
                                sh '''
                                    set -e
                                    echo "1. Login ke Docker Registry..."
                                    echo "$DOCKER_PASS" | docker login -u "$DOCKER_USER" --password-stdin
                                    echo "2. Memulai proses Docker Build..."
                                    docker build -t "$IMAGE_TAG" -t "$IMAGE_LATEST" -t "${APP_NAME}:latest" .
                                    echo "3. Push image versi spesifik & latest..."
                                    docker push "$IMAGE_TAG"
                                    docker push "$IMAGE_LATEST"
                                    docker logout
                                '''
                            } else {
                                bat '''
                                    echo 1. Login ke Docker Registry...
                                    echo %DOCKER_PASS%| docker login -u %DOCKER_USER% --password-stdin
                                    if %ERRORLEVEL% NEQ 0 exit /b %ERRORLEVEL%

                                    echo 2. Memulai proses Docker Build...
                                    docker build -t %IMAGE_TAG% -t %IMAGE_LATEST% -t %APP_NAME%:latest .
                                    if %ERRORLEVEL% NEQ 0 exit /b %ERRORLEVEL%

                                    echo 3. Push image versi spesifik...
                                    docker push %IMAGE_TAG%
                                    if %ERRORLEVEL% NEQ 0 exit /b %ERRORLEVEL%

                                    echo 4. Push image versi latest...
                                    docker push %IMAGE_LATEST%
                                    if %ERRORLEVEL% NEQ 0 exit /b %ERRORLEVEL%

                                    docker logout
                                '''
                            }
                        }
                    } else {
                        runLocal("docker build -t ${env.IMAGE_TAG} -t ${env.IMAGE_LATEST} -t ${env.APP_NAME}:latest .")
                    }
                }
            }
        }

        stage('Deploy (Docker Standalone)') {
            when {
                expression { params.DEPLOY_MODE == 'docker-standalone' }
            }
            steps {
                script {
                    deployCompose('docker-compose.yml', '1', 'prometheus')
                }
            }
        }

        stage('Deploy (Docker Multi-Replica)') {
            when {
                expression { params.DEPLOY_MODE == 'docker-multi-replica' }
            }
            steps {
                script {
                    if (!(params.REPLICA_COUNT?.trim() ==~ /^[1-9][0-9]*$/)) {
                        error('REPLICA_COUNT harus berupa angka >= 1.')
                    }
                    deployCompose('docker-compose.multi-replica.yml', params.REPLICA_COUNT.trim(), 'loadbalancer prometheus')
                }
            }
        }

        stage('Deploy (Minikube)') {
            when {
                expression { params.DEPLOY_MODE == 'minikube' }
            }
            steps {
                script {
                    if (params.DEPLOY_TARGET == 'linux-server') {
                        withCredentials([
                            sshUserPrivateKey(credentialsId: 'linux-server-ssh-key', keyFileVariable: 'SSH_KEY'),
                            file(credentialsId: 'sitako-env', variable: 'DOTENV_FILE'),
                            dockerCredentials()
                        ]) {
                            if (isUnix()) {
                                sh '''
                                    set -e
                                    chmod 600 "$SSH_KEY"
                                    REMOTE="${SERVER_USER}@${SERVER_HOST}"
                                    SSH_OPTS="-i $SSH_KEY -p $SERVER_PORT -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR"
                                    ssh $SSH_OPTS "$REMOTE" "mkdir -p '${SERVER_APP_DIR}' && echo '${DOCKER_PASS}' | docker login -u '${DOCKER_USER}' --password-stdin && docker pull '${IMAGE_TAG}' && docker tag '${IMAGE_TAG}' '${IMAGE_LATEST}' && docker tag '${IMAGE_TAG}' '${APP_NAME}:latest' && docker logout"
                                    ssh $SSH_OPTS "$REMOTE" "minikube image load '${APP_NAME}:latest' && docker image prune -f"
                                    scp -r -P "$SERVER_PORT" -i "$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR k8s "${REMOTE}:${SERVER_APP_DIR}/"
                                    ssh $SSH_OPTS "$REMOTE" "kubectl apply -f '${SERVER_APP_DIR}/k8s/00-namespace-and-config.yaml'"
                                    scp -P "$SERVER_PORT" -i "$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR "$DOTENV_FILE" "${REMOTE}:${SERVER_APP_DIR}/.env.k8s"
                                    ssh $SSH_OPTS "$REMOTE" "chmod 600 '${SERVER_APP_DIR}/.env.k8s' && kubectl create secret generic sitako-secret --from-env-file='${SERVER_APP_DIR}/.env.k8s' -n sitako --dry-run=client -o yaml | kubectl apply -f -"
                                    ssh $SSH_OPTS "$REMOTE" "kubectl apply -f '${SERVER_APP_DIR}/k8s/' && kubectl rollout restart deployment/sitako-app -n sitako && kubectl rollout status deployment/sitako-app -n sitako --timeout=300s && kubectl rollout status statefulset/database -n sitako --timeout=300s"
                                    if [ "${RUN_MIGRATION}" = "true" ]; then
                                        ssh $SSH_OPTS "$REMOTE" "kubectl exec -n sitako deploy/sitako-app -c backend -- npm run db:migrate:prod"
                                    fi
                                '''
                            } else {
                                powershell '''
                                    $ErrorActionPreference = 'Stop'
                                    $remote = "$($env:SERVER_USER)@$($env:SERVER_HOST)"
                                    $sshOptions = @('-i', $env:SSH_KEY, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=NUL', '-o', 'LogLevel=ERROR')
                                    $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
                                    icacls "$env:SSH_KEY" /inheritance:r | Out-Null
                                    icacls "$env:SSH_KEY" /grant:r "${currentUser}:F" | Out-Null

                                    & ssh -p $env:SERVER_PORT @sshOptions $remote "mkdir -p '$env:SERVER_APP_DIR' && echo '$env:DOCKER_PASS' | docker login -u '$env:DOCKER_USER' --password-stdin && docker pull '$env:IMAGE_TAG' && docker tag '$env:IMAGE_TAG' '$env:IMAGE_LATEST' && docker tag '$env:IMAGE_TAG' '${env:APP_NAME}:latest' && docker logout"
                                    if ($LASTEXITCODE -ne 0) { throw "Gagal pull image di server Linux." }
                                    & ssh -p $env:SERVER_PORT @sshOptions $remote "minikube image load '${env:APP_NAME}:latest' && docker image prune -f"
                                    & scp -r -P $env:SERVER_PORT @sshOptions k8s "${remote}:$env:SERVER_APP_DIR/"
                                    & ssh -p $env:SERVER_PORT @sshOptions $remote "kubectl apply -f '$env:SERVER_APP_DIR/k8s/00-namespace-and-config.yaml'"
                                    & scp -P $env:SERVER_PORT @sshOptions $env:DOTENV_FILE "${remote}:$env:SERVER_APP_DIR/.env.k8s"
                                    & ssh -p $env:SERVER_PORT @sshOptions $remote "chmod 600 '$env:SERVER_APP_DIR/.env.k8s' && kubectl create secret generic sitako-secret --from-env-file='$env:SERVER_APP_DIR/.env.k8s' -n sitako --dry-run=client -o yaml | kubectl apply -f -"
                                    & ssh -p $env:SERVER_PORT @sshOptions $remote "kubectl apply -f '$env:SERVER_APP_DIR/k8s/' && kubectl rollout restart deployment/sitako-app -n sitako && kubectl rollout status deployment/sitako-app -n sitako --timeout=300s && kubectl rollout status statefulset/database -n sitako --timeout=300s"
                                    if ($env:RUN_MIGRATION -eq 'true') {
                                        & ssh -p $env:SERVER_PORT @sshOptions $remote "kubectl exec -n sitako deploy/sitako-app -c backend -- npm run db:migrate:prod"
                                    }
                                '''
                            }
                        }
                    } else {
                        withCredentials([file(credentialsId: 'sitako-env', variable: 'DOTENV_FILE')]) {
                            if (isUnix()) {
                                sh '''
                                    set -e
                                    minikube image load sitako-server:latest
                                    kubectl apply -f k8s/00-namespace-and-config.yaml
                                    kubectl create secret generic sitako-secret --from-env-file="$DOTENV_FILE" -n sitako --dry-run=client -o yaml | kubectl apply -f -
                                    kubectl apply -f k8s/
                                    kubectl rollout restart deployment/sitako-app -n sitako
                                    kubectl rollout status deployment/sitako-app -n sitako --timeout=300s
                                    kubectl rollout status statefulset/database -n sitako --timeout=300s
                                '''
                                if (params.RUN_MIGRATION) {
                                    sh 'kubectl exec -n sitako deploy/sitako-app -c backend -- npm run db:migrate:prod'
                                }
                            } else {
                                powershell '''
                                    $ErrorActionPreference = 'Stop'
                                    minikube image load sitako-server:latest
                                    kubectl apply -f k8s/00-namespace-and-config.yaml
                                    kubectl create secret generic sitako-secret --from-env-file="$env:DOTENV_FILE" -n sitako --dry-run=client -o yaml | kubectl apply -f -
                                    kubectl apply -f k8s/
                                    kubectl rollout restart deployment/sitako-app -n sitako
                                    kubectl rollout status deployment/sitako-app -n sitako --timeout=300s
                                    kubectl rollout status statefulset/database -n sitako --timeout=300s
                                '''
                                if (params.RUN_MIGRATION) {
                                    powershell 'kubectl exec -n sitako deploy/sitako-app -c backend -- npm run db:migrate:prod'
                                }
                            }
                        }
                    }
                }
            }
        }

        stage('Health Check') {
            steps {
                script {
                    def healthPort = (params.DEPLOY_MODE == 'docker-multi-replica' || params.DEPLOY_MODE == 'minikube') ? '80' : '8080'
                    def healthPath = '/api/health'
                    withEnv(["HEALTH_PORT=${healthPort}", "HEALTH_PATH=${healthPath}"]) {
                        if (params.DEPLOY_TARGET == 'linux-server') {
                            withCredentials([sshUserPrivateKey(credentialsId: 'linux-server-ssh-key', keyFileVariable: 'SSH_KEY')]) {
                                if (isUnix()) {
                                    sh '''
                                        set -e
                                        chmod 600 "$SSH_KEY"
                                        REMOTE="${SERVER_USER}@${SERVER_HOST}"
                                        SSH_OPTS="-i $SSH_KEY -p $SERVER_PORT -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR"
                                        sleep 15
                                        healthy=0
                                        for attempt in $(seq 1 10); do
                                            echo "Mengecek status aplikasi di server Linux... (Percobaan $attempt dari 10)"
                                            if ssh $SSH_OPTS "$REMOTE" "TARGET=\\$(minikube ip 2>/dev/null || echo localhost); curl -sf --max-time 5 -o /dev/null http://\\$TARGET:${HEALTH_PORT}${HEALTH_PATH} || curl -sf --max-time 5 -o /dev/null http://localhost:${HEALTH_PORT}${HEALTH_PATH}"; then
                                                healthy=1
                                                break
                                            fi
                                            sleep 10
                                        done
                                        if [ "$healthy" -ne 1 ]; then
                                            echo "Aplikasi gagal berjalan atau tidak merespons setelah 10 percobaan." >&2
                                            exit 1
                                        fi
                                        echo "Health check berhasil!"
                                    '''
                                } else {
                                    powershell '''
                                        $ErrorActionPreference = 'Stop'
                                        $remote = "$($env:SERVER_USER)@$($env:SERVER_HOST)"
                                        $sshOptions = @('-i', $env:SSH_KEY, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=NUL', '-o', 'LogLevel=ERROR')
                                        $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
                                        icacls "$env:SSH_KEY" /inheritance:r | Out-Null
                                        icacls "$env:SSH_KEY" /grant:r "${currentUser}:F" | Out-Null

                                        Start-Sleep -Seconds 15
                                        $healthy = $false
                                        for ($attempt = 1; $attempt -le 10 -and -not $healthy; $attempt++) {
                                            Write-Host "Mengecek status aplikasi di server Linux... (Percobaan $attempt dari 10)"
                                            & ssh -p $env:SERVER_PORT @sshOptions $remote "TARGET=\$(minikube ip 2>/dev/null || echo localhost); curl -sf --max-time 5 -o /dev/null http://\$TARGET:$env:HEALTH_PORT$env:HEALTH_PATH || curl -sf --max-time 5 -o /dev/null http://localhost:$env:HEALTH_PORT$env:HEALTH_PATH"
                                            $healthy = $LASTEXITCODE -eq 0
                                            if (-not $healthy) { Start-Sleep -Seconds 10 }
                                        }
                                        if (-not $healthy) { throw "Aplikasi gagal berjalan atau tidak merespons setelah 10 percobaan." }
                                        Write-Host "Health check berhasil!"
                                    '''
                                }
                            }
                        } else {
                            if (isUnix()) {
                                sh '''
                                    set -e
                                    sleep 10
                                    for attempt in $(seq 1 10); do
                                        echo "Mengecek status aplikasi lokal... (Percobaan $attempt dari 10)"
                                        if curl -sf --max-time 5 -o /dev/null "http://localhost:${HEALTH_PORT}${HEALTH_PATH}"; then
                                            echo "Health check berhasil!"
                                            exit 0
                                        fi
                                        sleep 5
                                    done
                                    echo "Aplikasi gagal merespons setelah 10 percobaan." >&2
                                    exit 1
                                '''
                            } else {
                                powershell '''
                                    $ErrorActionPreference = 'Stop'
                                    Start-Sleep -Seconds 10
                                    $healthy = $false
                                    for ($attempt = 1; $attempt -le 10 -and -not $healthy; $attempt++) {
                                        Write-Host "Mengecek status aplikasi lokal... (Percobaan $attempt dari 10)"
                                        & curl.exe -sf --max-time 5 -o NUL "http://localhost:$($env:HEALTH_PORT)$($env:HEALTH_PATH)"
                                        $healthy = $LASTEXITCODE -eq 0
                                        if (-not $healthy) { Start-Sleep -Seconds 5 }
                                    }
                                    if (-not $healthy) { throw "Aplikasi gagal merespons setelah 10 percobaan." }
                                    Write-Host "Health check berhasil!"
                                '''
                            }
                        }
                    }
                }
            }
        }
    }

    post {
        always {
            deleteDir()
        }
        success {
            echo "Pipeline SITAKO (${params.DEPLOY_TARGET} / ${params.DEPLOY_MODE}) selesai dengan sukses."
        }
        failure {
            echo "Pipeline SITAKO (${params.DEPLOY_TARGET} / ${params.DEPLOY_MODE}) gagal."
        }
    }
}

def dockerCredentials() {
    return usernamePassword(
        credentialsId: 'docker-registry-creds',
        usernameVariable: 'DOCKER_USER',
        passwordVariable: 'DOCKER_PASS'
    )
}

def runLocal(String command) {
    if (isUnix()) {
        sh """
            set -e
            ${command}
        """
    } else {
        powershell """
            \$ErrorActionPreference = 'Stop'
            ${command}
            if (\$LASTEXITCODE -ne 0) { exit \$LASTEXITCODE }
        """
    }
}

// Menjalankan script ke server Linux via SSH (mendukung agent Jenkins Linux maupun Windows).
def onLinuxServer(String bashScript, List extraCredentials = []) {
    withCredentials([sshUserPrivateKey(credentialsId: 'linux-server-ssh-key', keyFileVariable: 'SSH_KEY')] + extraCredentials) {
        if (isUnix()) {
            sh """
                set -e
                chmod 600 "\$SSH_KEY"
                REMOTE="\${SERVER_USER}@\${SERVER_HOST}"
                SSH_OPTS="-i \$SSH_KEY -p \$SERVER_PORT -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR"

                runSsh() {
                    ssh \$SSH_OPTS "\$REMOTE" "\$1"
                }

                copyToServer() {
                    scp -r -P "\$SERVER_PORT" -i "\$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR "\$1" "\${REMOTE}:\$2"
                }

                pullImageOnServer() {
                    runSsh "mkdir -p '\${SERVER_APP_DIR}' && echo '\${DOCKER_PASS}' | docker login -u '\${DOCKER_USER}' --password-stdin && docker pull '\${IMAGE_TAG}' && docker tag '\${IMAGE_TAG}' '\${IMAGE_LATEST}' && docker tag '\${IMAGE_TAG}' '\${APP_NAME}:latest' && docker logout"
                }

                ${bashScript}
            """
        } else {
            powershell """
                \$ErrorActionPreference = 'Stop'
                \$remote = "\$(\$env:SERVER_USER)@\$(\$env:SERVER_HOST)"
                \$sshOptions = @('-i', \$env:SSH_KEY, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=NUL', '-o', 'LogLevel=ERROR')
                \$currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
                icacls "\$env:SSH_KEY" /inheritance:r | Out-Null
                icacls "\$env:SSH_KEY" /grant:r "\${currentUser}:F" | Out-Null

                function runSsh([string]\$command) {
                    & ssh -p \$env:SERVER_PORT @sshOptions \$remote \$command
                    if (\$LASTEXITCODE -ne 0) { throw "Perintah SSH gagal: \$command" }
                }

                function copyToServer([string]\$source, [string]\$target) {
                    if (-not (Test-Path -LiteralPath \$source)) {
                        throw "'\$source' tidak ditemukan di workspace (\$(Get-Location))."
                    }
                    & scp -r -P \$env:SERVER_PORT @sshOptions \$source "\${remote}:\$target"
                    if (\$LASTEXITCODE -ne 0) { throw "Transfer '\$source' gagal." }
                }

                function pullImageOnServer {
                    & ssh -p \$env:SERVER_PORT @sshOptions \$remote "mkdir -p '\$env:SERVER_APP_DIR' && echo '\$env:DOCKER_PASS' | docker login -u '\$env:DOCKER_USER' --password-stdin && docker pull '\$env:IMAGE_TAG' && docker tag '\$env:IMAGE_TAG' '\$env:IMAGE_LATEST' && docker tag '\$env:IMAGE_TAG' '\${env:APP_NAME}:latest' && docker logout"
                    if (\$LASTEXITCODE -ne 0) { throw "Gagal pull image di server Linux." }
                }
            """ + convertBashScriptForPs(bashScript)
        }
    }
}

def convertBashScriptForPs(String script) {
    // Gunakan blok PowerShell native hanya jika agent Jenkins Windows;
    // untuk kesederhanaan, deployCompose memanggil branch terpisah sesuai isUnix().
    return script
}

def deployCompose(String composeFile, String appScale, String edgeServices) {
    def isStandalone = composeFile == 'docker-compose.yml'
    def otherComposeFile = isStandalone ? 'docker-compose.multi-replica.yml' : 'docker-compose.yml'
    def otherNetwork = isStandalone ? 'sitako-network' : 'sitako-server_backend'

    withEnv([
        "COMPOSE_FILE=${composeFile}",
        "APP_SCALE=${appScale}",
        "EDGE_SERVICES=${edgeServices}",
        "OTHER_COMPOSE_FILE=${otherComposeFile}",
        "OTHER_NETWORK=${otherNetwork}"
    ]) {
        if (params.DEPLOY_TARGET == 'linux-server') {
            withCredentials([
                sshUserPrivateKey(credentialsId: 'linux-server-ssh-key', keyFileVariable: 'SSH_KEY'),
                file(credentialsId: 'sitako-env', variable: 'SITAKO_ENV_FILE'),
                dockerCredentials()
            ]) {
                def remoteCommands = """
                    set -e
                    cd "\${SERVER_APP_DIR}"
                    if docker network inspect "\${OTHER_NETWORK}" >/dev/null 2>&1; then
                        docker compose -f "\${OTHER_COMPOSE_FILE}" down
                    fi
                    docker compose -f "\${COMPOSE_FILE}" up -d --remove-orphans database redis postgres_exporter redis_exporter
                    if [ "\${RUN_MIGRATION}" = "true" ]; then
                        docker compose -f "\${COMPOSE_FILE}" run --rm -T migrate
                    fi
                    docker compose -f "\${COMPOSE_FILE}" up -d --no-deps --scale app=\${APP_SCALE} --remove-orphans app
                    docker compose -f "\${COMPOSE_FILE}" up -d --no-deps --force-recreate \${EDGE_SERVICES}
                    docker image prune -f
                """
                if (isUnix()) {
                    sh """
                        set -e
                        chmod 600 "\$SSH_KEY"
                        REMOTE="\${SERVER_USER}@\${SERVER_HOST}"
                        SSH_OPTS="-i \$SSH_KEY -p \$SERVER_PORT -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR"
                        ssh \$SSH_OPTS "\$REMOTE" "mkdir -p '\${SERVER_APP_DIR}/infra' && echo '\${DOCKER_PASS}' | docker login -u '\${DOCKER_USER}' --password-stdin && docker pull '\${IMAGE_TAG}' && docker tag '\${IMAGE_TAG}' '\${IMAGE_LATEST}' && docker tag '\${IMAGE_TAG}' '\${APP_NAME}:latest' && docker logout"
                        scp -P "\$SERVER_PORT" -i "\$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR "\${COMPOSE_FILE}" "\${OTHER_COMPOSE_FILE}" "\${REMOTE}:\${SERVER_APP_DIR}/"
                        scp -r -P "\$SERVER_PORT" -i "\$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR infra/nginx infra/prometheus.yml "\${REMOTE}:\${SERVER_APP_DIR}/infra/"
                        scp -P "\$SERVER_PORT" -i "\$SSH_KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR "\${SITAKO_ENV_FILE}" "\${REMOTE}:\${SERVER_APP_DIR}/.env"
                        ssh \$SSH_OPTS "\$REMOTE" "chmod 600 '\${SERVER_APP_DIR}/.env'"
                        ssh \$SSH_OPTS "\$REMOTE" '${remoteCommands}'
                    """
                } else {
                    powershell '''
                        $ErrorActionPreference = 'Stop'
                        $remote = "$($env:SERVER_USER)@$($env:SERVER_HOST)"
                        $sshOptions = @('-i', $env:SSH_KEY, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=NUL', '-o', 'LogLevel=ERROR')
                        $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
                        icacls "$env:SSH_KEY" /inheritance:r | Out-Null
                        icacls "$env:SSH_KEY" /grant:r "${currentUser}:F" | Out-Null

                        & ssh -p $env:SERVER_PORT @sshOptions $remote "mkdir -p '$env:SERVER_APP_DIR/infra' && echo '$env:DOCKER_PASS' | docker login -u '$env:DOCKER_USER' --password-stdin && docker pull '$env:IMAGE_TAG' && docker tag '$env:IMAGE_TAG' '$env:IMAGE_LATEST' && docker tag '$env:IMAGE_TAG' '${env:APP_NAME}:latest' && docker logout"
                        if ($LASTEXITCODE -ne 0) { throw "Gagal pull image di server Linux." }

                        & scp -P $env:SERVER_PORT @sshOptions $env:COMPOSE_FILE $env:OTHER_COMPOSE_FILE "${remote}:$env:SERVER_APP_DIR/"
                        & scp -r -P $env:SERVER_PORT @sshOptions infra/nginx infra/prometheus.yml "${remote}:$env:SERVER_APP_DIR/infra/"
                        & scp -P $env:SERVER_PORT @sshOptions $env:SITAKO_ENV_FILE "${remote}:$env:SERVER_APP_DIR/.env"
                        if ($LASTEXITCODE -ne 0) { throw "Gagal menyalin file konfigurasi ke server Linux." }

                        & ssh -p $env:SERVER_PORT @sshOptions $remote "chmod 600 '$env:SERVER_APP_DIR/.env' && cd '$env:SERVER_APP_DIR' && if docker network inspect $env:OTHER_NETWORK >/dev/null 2>&1; then docker compose -f $env:OTHER_COMPOSE_FILE down; fi && docker compose -f $env:COMPOSE_FILE up -d --remove-orphans database redis postgres_exporter redis_exporter && if [ '$env:RUN_MIGRATION' = 'true' ]; then docker compose -f $env:COMPOSE_FILE run --rm -T migrate; fi && docker compose -f $env:COMPOSE_FILE up -d --no-deps --scale app=$env:APP_SCALE --remove-orphans app && docker compose -f $env:COMPOSE_FILE up -d --no-deps --force-recreate $env:EDGE_SERVICES && docker image prune -f"
                        if ($LASTEXITCODE -ne 0) { throw "Gagal menjalankan Docker Compose di server Linux." }
                    '''
                }
            }
        } else {
            withCredentials([file(credentialsId: 'sitako-env', variable: 'SITAKO_ENV_FILE')]) {
                if (isUnix()) {
                    sh """
                        set -e
                        cp "\$SITAKO_ENV_FILE" .env
                        docker compose -f ${otherComposeFile} down 2>/dev/null || true
                        docker compose -f ${composeFile} up -d --remove-orphans database redis postgres_exporter redis_exporter
                        if [ "\${RUN_MIGRATION}" = "true" ]; then
                            docker compose -f ${composeFile} run --rm -T migrate
                        fi
                        docker compose -f ${composeFile} up -d --no-deps --scale app=${appScale} --remove-orphans app
                        docker compose -f ${composeFile} up -d --no-deps --force-recreate ${edgeServices}
                    """
                } else {
                    powershell """
                        \$ErrorActionPreference = 'Stop'
                        Copy-Item -LiteralPath "\$env:SITAKO_ENV_FILE" -Destination ".env" -Force
                        docker compose -f ${otherComposeFile} down 2>\$null
                        docker compose -f ${composeFile} up -d --remove-orphans database redis postgres_exporter redis_exporter
                        if (\$LASTEXITCODE -ne 0) { exit \$LASTEXITCODE }
                        if (\$env:RUN_MIGRATION -eq 'true') {
                            docker compose -f ${composeFile} run --rm -T migrate
                            if (\$LASTEXITCODE -ne 0) { exit \$LASTEXITCODE }
                        }
                        docker compose -f ${composeFile} up -d --no-deps --scale app=${appScale} --remove-orphans app
                        if (\$LASTEXITCODE -ne 0) { exit \$LASTEXITCODE }
                        docker compose -f ${composeFile} up -d --no-deps --force-recreate ${edgeServices}
                        if (\$LASTEXITCODE -ne 0) { exit \$LASTEXITCODE }
                    """
                }
            }
        }
    }
}
