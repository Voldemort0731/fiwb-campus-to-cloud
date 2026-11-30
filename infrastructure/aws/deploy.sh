#!/bin/bash
# FiWbAI Career Intelligence — AWS Deployment Script
# Region: ap-south-1 (Mumbai)
# Run this after configuring AWS CLI: aws configure

set -e

REGION="ap-south-1"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
ECR_REPO="fiwb-backend"
ECS_CLUSTER="fiwb-cluster"
ECS_SERVICE="fiwb-backend-service"
S3_BUCKET="fiwb-cvs-${ACCOUNT_ID}"
LAMBDA_FUNCTION="fiwb-career-tools"

echo "🚀 Starting FiWbAI AWS Deployment"
echo "Account: $ACCOUNT_ID | Region: $REGION"

# ── 1. Create S3 bucket for CVs ──────────────────────────────────────────────
echo "📦 Creating S3 bucket..."
aws s3api create-bucket \
  --bucket "$S3_BUCKET" \
  --region "$REGION" \
  --create-bucket-configuration LocationConstraint="$REGION" 2>/dev/null || echo "Bucket already exists"

aws s3api put-bucket-encryption \
  --bucket "$S3_BUCKET" \
  --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'

# ── 2. Create ECR repo and push backend image ────────────────────────────────
echo "🐳 Building and pushing Docker image..."
aws ecr create-repository --repository-name "$ECR_REPO" --region "$REGION" 2>/dev/null || echo "ECR repo exists"
ECR_URI="$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$ECR_REPO"

aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$ECR_URI"
docker build -t "$ECR_REPO" ./backend
docker tag "$ECR_REPO:latest" "$ECR_URI:latest"
docker push "$ECR_URI:latest"

# ── 3. Deploy Lambda career tools ────────────────────────────────────────────
echo "⚡ Packaging Lambda functions..."
cd backend
zip -r ../infrastructure/aws/lambda_career_tools.zip app/lambdas/ app/services/career_agent.py -x "*.pyc"
cd ..

LAMBDA_ROLE_ARN="arn:aws:iam::${ACCOUNT_ID}:role/fiwb-lambda-role"

aws lambda create-function \
  --function-name "$LAMBDA_FUNCTION" \
  --runtime python3.12 \
  --role "$LAMBDA_ROLE_ARN" \
  --handler app.lambdas.fetch_extract.lambda_handler \
  --zip-file fileb://infrastructure/aws/lambda_career_tools.zip \
  --region "$REGION" \
  --timeout 60 \
  --memory-size 512 \
  --environment "Variables={SUPERMEMORY_API_KEY=$(aws secretsmanager get-secret-value --secret-id fiwb/supermemory_key --query SecretString --output text),OPENAI_API_KEY=$(aws secretsmanager get-secret-value --secret-id fiwb/openai_key --query SecretString --output text),SERPAPI_KEY=$(aws secretsmanager get-secret-value --secret-id fiwb/serpapi_key --query SecretString --output text),BACKEND_URL=http://fiwb-backend-alb-dns-here}" \
  2>/dev/null || aws lambda update-function-code \
  --function-name "$LAMBDA_FUNCTION" \
  --zip-file fileb://infrastructure/aws/lambda_career_tools.zip \
  --region "$REGION"

echo "✅ Lambda deployed: $LAMBDA_FUNCTION"

# ── 4. Store secrets in Secrets Manager ─────────────────────────────────────
echo "🔐 Storing secrets..."
store_secret() {
  local name=$1
  local value=$2
  aws secretsmanager create-secret --name "$name" --secret-string "$value" --region "$REGION" 2>/dev/null || \
  aws secretsmanager update-secret --secret-id "$name" --secret-string "$value" --region "$REGION"
}

echo "Enter your API keys to store in Secrets Manager:"
read -p "SUPERMEMORY_API_KEY: " SM_KEY
read -p "OPENAI_API_KEY: " OAI_KEY
read -p "SERPAPI_KEY: " SERP_KEY

store_secret "fiwb/supermemory_key" "$SM_KEY"
store_secret "fiwb/openai_key" "$OAI_KEY"
store_secret "fiwb/serpapi_key" "$SERP_KEY"

# ── 5. Create Bedrock Agent ──────────────────────────────────────────────────
echo "🤖 Creating Bedrock Agent..."
BEDROCK_AGENT_ID=$(aws bedrock-agent create-agent \
  --agent-name "FiWbAI-CareerAgent" \
  --foundation-model "anthropic.claude-3-5-sonnet-20241022-v2:0" \
  --instruction "$(cat infrastructure/aws/bedrock_agent_config.json | python3 -c 'import json,sys; print(json.load(sys.stdin)["instruction"])')" \
  --idle-session-ttl-in-seconds 1800 \
  --agent-resource-role-arn "arn:aws:iam::${ACCOUNT_ID}:role/fiwb-bedrock-role" \
  --region "$REGION" \
  --query 'agent.agentId' \
  --output text)

echo "Bedrock Agent ID: $BEDROCK_AGENT_ID"
echo "Add to .env: BEDROCK_AGENT_ID=$BEDROCK_AGENT_ID"

# ── 6. Create ECS Cluster ────────────────────────────────────────────────────
echo "🚢 Setting up ECS Fargate..."
aws ecs create-cluster --cluster-name "$ECS_CLUSTER" --region "$REGION" 2>/dev/null || echo "Cluster exists"

echo ""
echo "✅ Deployment complete!"
echo ""
echo "📋 Next steps:"
echo "  1. Create ECS task definition using ecs_task_definition.json"
echo "  2. Set up RDS Aurora Serverless and update DATABASE_URL"
echo "  3. Deploy Amplify frontend: amplify init && amplify publish"
echo "  4. Update .env on EC2/ECS with:"
echo "     BEDROCK_AGENT_ID=$BEDROCK_AGENT_ID"
echo "     USE_BEDROCK_AGENT=true"
echo "     CV_BUCKET_NAME=$S3_BUCKET"
