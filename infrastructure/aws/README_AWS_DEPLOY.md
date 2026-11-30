# 🚀 FiWbAI AWS Deployment Guide

> **Region:** ap-south-1 (Mumbai) · **Stack:** ECS Fargate + Bedrock Agent + RDS Aurora + Lambda + Amplify

---

## 📋 Prerequisites

Before running the deployment script, make sure you have:

| Tool | Install | Version |
|------|---------|---------|
| **AWS CLI** | [aws.amazon.com/cli](https://aws.amazon.com/cli/) | v2+ |
| **Docker** | [docker.com](https://www.docker.com/get-started/) | 20+ |
| **Node.js** | [nodejs.org](https://nodejs.org/) | 18+ |
| **Python** | [python.org](https://www.python.org/) | 3.12+ |

Configure the AWS CLI with your credentials:

```bash
aws configure
# AWS Access Key ID: <your key>
# AWS Secret Access Key: <your secret>
# Default region name: ap-south-1
# Default output format: json
```

---

## 🔐 One-Time IAM Setup

You need to create three IAM roles before running the deploy script. Do this once in the AWS Console or via CLI.

### 1. `fiwb-lambda-role` — Lambda execution role
```bash
aws iam create-role \
  --role-name fiwb-lambda-role \
  --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}'

# Attach required policies
aws iam attach-role-policy --role-name fiwb-lambda-role \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam attach-role-policy --role-name fiwb-lambda-role \
  --policy-arn arn:aws:iam::aws:policy/SecretsManagerReadWrite
```

### 2. `fiwb-bedrock-role` — Bedrock Agent execution role
```bash
aws iam create-role \
  --role-name fiwb-bedrock-role \
  --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"bedrock.amazonaws.com"},"Action":"sts:AssumeRole"}]}'

aws iam attach-role-policy --role-name fiwb-bedrock-role \
  --policy-arn arn:aws:iam::aws:policy/AmazonBedrockFullAccess
```

### 3. `fiwb-ecs-task-role` — ECS Fargate task role
```bash
aws iam create-role \
  --role-name fiwb-ecs-task-role \
  --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ecs-tasks.amazonaws.com"},"Action":"sts:AssumeRole"}]}'

aws iam attach-role-policy --role-name fiwb-ecs-task-role \
  --policy-arn arn:aws:iam::aws:policy/AmazonBedrockFullAccess
aws iam attach-role-policy --role-name fiwb-ecs-task-role \
  --policy-arn arn:aws:iam::aws:policy/SecretsManagerReadWrite
aws iam attach-role-policy --role-name fiwb-ecs-task-role \
  --policy-arn arn:aws:iam::aws:policy/AmazonS3FullAccess
```

> **Note:** The standard `ecsTaskExecutionRole` should already exist in your account. If not, see [AWS docs](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html).

---

## 🔑 Getting a SerpAPI Key (Free Tier)

SerpAPI powers the web search tool inside the Bedrock Agent.

1. Go to **[serpapi.com](https://serpapi.com/)** and sign up for a free account
2. The **free tier gives 100 searches/month** — enough for hackathon demos
3. Copy your API key from the dashboard
4. You'll be prompted to enter it during `deploy.sh`

> **Tip:** For production usage, consider the Hobby plan (~$50/month for 5,000 searches).

---

## ▶️ Running `deploy.sh`

From the repo root:

```bash
chmod +x infrastructure/aws/deploy.sh
./infrastructure/aws/deploy.sh
```

The script will:
1. 📦 Create an **S3 bucket** (`fiwb-cvs-<account_id>`) for CV storage with AES-256 encryption
2. 🐳 Build the **Docker image**, push it to **ECR**
3. ⚡ Package and deploy the **Lambda** function (`fiwb-career-tools`)
4. 🔐 Prompt you for API keys and store them in **Secrets Manager**
5. 🤖 Create the **Bedrock Agent** with Claude 3.5 Sonnet
6. 🚢 Create the **ECS Fargate cluster**

After it finishes, note the printed `BEDROCK_AGENT_ID` — you'll need it next.

---

## 🗄️ Setting Up RDS Aurora Serverless

The backend needs a PostgreSQL-compatible database.

```bash
# Create the Aurora Serverless v2 cluster
aws rds create-db-cluster \
  --db-cluster-identifier fiwb-db \
  --engine aurora-postgresql \
  --engine-version 15.4 \
  --serverless-v2-scaling-configuration MinCapacity=0.5,MaxCapacity=4 \
  --master-username fiwbadmin \
  --master-user-password YOUR_SECURE_PASSWORD \
  --region ap-south-1

# Create the DB instance
aws rds create-db-instance \
  --db-instance-identifier fiwb-db-instance \
  --db-cluster-identifier fiwb-db \
  --db-instance-class db.serverless \
  --engine aurora-postgresql \
  --region ap-south-1
```

Once the cluster is available (~5 min), store the connection string in Secrets Manager:

```bash
aws secretsmanager create-secret \
  --name fiwb/database_url \
  --secret-string "postgresql://fiwbadmin:YOUR_SECURE_PASSWORD@<cluster-endpoint>:5432/fiwb" \
  --region ap-south-1
```

---

## 🤖 Enabling Bedrock Agent Mode

After deploying, set the flag in your ECS task / environment:

```bash
# Store the Bedrock Agent IDs (output from deploy.sh)
aws secretsmanager create-secret --name fiwb/bedrock_agent_id \
  --secret-string "YOUR_BEDROCK_AGENT_ID" --region ap-south-1

aws secretsmanager create-secret --name fiwb/bedrock_agent_alias_id \
  --secret-string "TSTALIASID" --region ap-south-1  # default test alias
```

Then register the ECS task definition:

```bash
aws ecs register-task-definition \
  --cli-input-json file://infrastructure/aws/ecs_task_definition.json \
  --region ap-south-1
```

The `USE_BEDROCK_AGENT=true` environment variable is already set in `ecs_task_definition.json`. This tells the FastAPI backend to route career search requests through the Bedrock Agent instead of the local pipeline.

---

## 🌐 Deploying the Frontend (Amplify)

1. Install the Amplify CLI:
   ```bash
   npm install -g @aws-amplify/cli
   amplify configure
   ```

2. In the repo root:
   ```bash
   amplify init
   amplify publish
   ```

3. After publish, copy the Amplify URL (e.g. `https://main.d1xyz.amplifyapp.com`) and:
   - Update `FRONTEND_URL` in `ecs_task_definition.json`
   - Add it to your CORS config in the FastAPI backend

The `amplify.yml` in this folder is auto-detected by Amplify for CI/CD builds on `git push`.

---

## ✅ Verifying the Deployment

```bash
# 1. Check ECS service is running
aws ecs describe-services \
  --cluster fiwb-cluster \
  --services fiwb-backend-service \
  --region ap-south-1 \
  --query 'services[0].{Status:status,Running:runningCount,Desired:desiredCount}'

# 2. Health check the backend via ALB
curl https://YOUR_ALB_DNS/health

# 3. Trigger a test agent run
curl -X POST https://YOUR_ALB_DNS/api/career/trigger \
  -H "Content-Type: application/json" \
  -d '{"user_email": "test@example.com", "user_id": 1}'

# 4. Check Lambda logs
aws logs tail /aws/lambda/fiwb-career-tools --follow --region ap-south-1
```

---

## 💰 Cost Estimate (Demo / Hackathon Load)

| Service | Config | Est. Cost/Month |
|---------|--------|----------------|
| **ECS Fargate** | 0.25 vCPU, 0.5 GB, ~20 hrs/day | ~\$3–5 |
| **AWS Bedrock** | Claude 3.5 Sonnet, ~50 agent runs/day | ~\$3–6 |
| **RDS Aurora Serverless v2** | 0.5–1 ACU, minimal usage | ~\$2–4 |
| **Lambda** | 512 MB, ~500 invocations/day | ~\$0.50 |
| **S3** | CV storage, <1 GB | ~\$0.02 |
| **Secrets Manager** | 8 secrets | ~\$0.32 |
| **ECR** | 1 image | ~\$0.10 |
| **CloudWatch Logs** | Moderate volume | ~\$0.50 |
| **Total** | | **~\$10–17/month** |

> [!TIP]
> To minimize costs during development, stop the ECS service when not demoing:
> ```bash
> aws ecs update-service --cluster fiwb-cluster --service fiwb-backend-service --desired-count 0 --region ap-south-1
> ```

---

## 🆘 Troubleshooting

| Issue | Fix |
|-------|-----|
| Lambda timeout | Increase `--timeout` to 120s in `deploy.sh` |
| Bedrock access denied | Enable Claude 3.5 Sonnet in Bedrock console → Model access |
| ECS task failing | Check CloudWatch logs: `/ecs/fiwb-backend` |
| Aurora not reachable | Ensure ECS security group allows port 5432 to RDS SG |
| Amplify build fails | Check `amplify.yml` — `baseDirectory` must match Next.js output |
