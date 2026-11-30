import os, sys, json
from dotenv import load_dotenv
import boto3

load_dotenv("backend/.env")

region = os.getenv("AWS_REGION", "ap-south-1")
ak = os.getenv("AWS_ACCESS_KEY_ID")
sk = os.getenv("AWS_SECRET_ACCESS_KEY")

print(f"Region: {region}, Key: ...{ak[-4:] if ak else 'None'}")

session = boto3.Session(
    aws_access_key_id=ak,
    aws_secret_access_key=sk,
    region_name=region
)

# 1. EC2 Details
try:
    ec2 = session.client("ec2")
    res = ec2.describe_instances(InstanceIds=["i-0b5d8ade652751d43"])
    inst = res["Reservations"][0]["Instances"][0]
    print("EC2 Instance Type:", inst.get("InstanceType"))
    print("EC2 State:", inst.get("State", {}).get("Name"))
    print("EC2 Public IP:", inst.get("PublicIpAddress"))
    print("EC2 Launch Time:", str(inst.get("LaunchTime")))
    
    # Check Elastic IP
    eips = ec2.describe_addresses()
    matched_eips = [a.get("PublicIp") for a in eips.get("Addresses", []) if a.get("InstanceId") == "i-0b5d8ade652751d43"]
    print("Elastic IP associated:", matched_eips if matched_eips else "NO (Dynamic public IP)")
    
    # Security Groups
    sgs = inst.get("SecurityGroups", [])
    print("Security Groups:", sgs)
    if sgs:
        sg_res = ec2.describe_security_groups(GroupIds=[sgs[0]["GroupId"]])
        for rule in sg_res["SecurityGroups"][0].get("IpPermissions", []):
            ports = f"{rule.get('FromPort')}-{rule.get('ToPort')}" if rule.get('FromPort') == rule.get('ToPort') else f"{rule.get('FromPort')}..{rule.get('ToPort')}"
            ranges = [r.get("CidrIp") for r in rule.get("IpRanges", [])]
            print(f"  Ingress: Proto={rule.get('IpProtocol')} Port={ports} CIDRs={ranges}")
except Exception as e:
    print("EC2 audit error:", e)

# 2. S3 Bucket
try:
    s3 = session.client("s3")
    bucket = "fiwb-cvs-911615336089"
    objs = s3.list_objects_v2(Bucket=bucket)
    print(f"S3 Bucket '{bucket}' object count:", objs.get("KeyCount", 0))
    if objs.get("KeyCount", 0) > 0:
        for o in objs.get("Contents", [])[:5]:
            print(f"  Key: {o.get('Key')} ({o.get('Size')} bytes)")
except Exception as e:
    print("S3 audit error:", e)

# 3. Lambda
try:
    lam = session.client("lambda")
    fn = lam.get_function(FunctionName="fiwb-career-tools")
    print("Lambda 'fiwb-career-tools' State:", fn.get("Configuration", {}).get("State", "Active"))
    print("Lambda LastModified:", fn.get("Configuration", {}).get("LastModified"))
except Exception as e:
    print("Lambda audit error:", e)

# 4. Bedrock
try:
    bedrock = session.client("bedrock")
    models = bedrock.list_foundation_models()
    print("Bedrock accessible in ap-south-1. Total foundation models listed:", len(models.get("modelSummaries", [])))
except Exception as e:
    print("Bedrock audit error / access:", e)
