#!/bin/bash
set -e

echo "=== 🚀 FIWB AI Hackathon Cloud Deployment on AWS ==="
export DEBIAN_FRONTEND=noninteractive

echo "1. Installing system dependencies..."
sudo apt-get update -y
sudo apt-get install -y python3 python3-pip python3-venv curl wget git nginx build-essential

echo "2. Installing Node.js 20 LTS..."
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
sudo npm install -g pm2

echo "Node version: $(node -v)"
echo "NPM version: $(npm -v)"
echo "Python version: $(python3 --version)"

echo "3. Extracting deployment package..."
cd /home/ubuntu
mkdir -p /home/ubuntu/fiwb-app
tar -xzf /home/ubuntu/deploy_package.tar.gz -C /home/ubuntu/fiwb-app
cd /home/ubuntu/fiwb-app

PUBLIC_IP=$(curl -s http://169.254.169.254/latest/meta-data/public-ipv4 || echo "13.233.208.165")
echo "Public IP detected: $PUBLIC_IP"

echo "4. Setting up backend environment..."
cat << 'EOF' > backend/.env
SUPERMEMORY_URL=https://api.supermemory.ai
SUPERMEMORY_API_KEY=your_supermemory_api_key_here
GEMINI_API_KEY=your_gemini_api_key_here
LLM_PROVIDER=openai
OPENAI_API_KEY=your_openai_api_key_here
GOOGLE_CLIENT_ID=your_google_client_id_here
GOOGLE_CLIENT_SECRET=your_google_client_secret_here
DATABASE_URL=sqlite+aiosqlite:///./fiwb.db
GOOGLE_PICKER_API_KEY=your_google_picker_api_key_here
SERPAPI_KEY=your_serpapi_key_here
AWS_ACCESS_KEY_ID=your_aws_access_key_id_here
AWS_SECRET_ACCESS_KEY=your_aws_secret_access_key_here
AWS_REGION=ap-south-1
USE_BEDROCK_AGENT=false
EOF

echo "BACKEND_URL=http://$PUBLIC_IP:8002" >> backend/.env
echo "FRONTEND_URL=http://$PUBLIC_IP:3000" >> backend/.env
cp backend/.env .env

echo "5. Setting up Python virtual environment..."
cd /home/ubuntu/fiwb-app/backend
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
pip install boto3 botocore beautifulsoup4

echo "6. Setting up frontend environment..."
cd /home/ubuntu/fiwb-app/frontend
echo "NEXT_PUBLIC_API_URL=http://$PUBLIC_IP:8002" > .env.local
npm install
npm run build

echo "7. Starting services with PM2..."
cd /home/ubuntu/fiwb-app/backend
pm2 delete fiwb-backend 2>/dev/null || true
pm2 start "/home/ubuntu/fiwb-app/backend/venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8002" --name fiwb-backend

cd /home/ubuntu/fiwb-app/frontend
pm2 delete fiwb-frontend 2>/dev/null || true
pm2 start "npm start -- -p 3000 -H 0.0.0.0" --name fiwb-frontend

pm2 save
sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u ubuntu --hp /home/ubuntu

echo "=== ✅ All services deployed and started on AWS! ==="
echo "Frontend: http://$PUBLIC_IP:3000"
echo "Backend:  http://$PUBLIC_IP:8002"
echo "Health:   http://$PUBLIC_IP:8002/health"
echo "Docs:     http://$PUBLIC_IP:8002/docs"
