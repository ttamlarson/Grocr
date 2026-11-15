import hashlib, hmac, os, jwt
from datetime import datetime, timedelta, timezone
from .config import settings

def hash_password(password:str)->str:
    salt=os.urandom(16); digest=hashlib.pbkdf2_hmac('sha256',password.encode(),salt,310000)
    return salt.hex()+':'+digest.hex()
def verify_password(password:str, stored:str)->bool:
    try:
        salt_hex,digest_hex=stored.split(':',1)
        test=hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt_hex),310000).hex()
        return hmac.compare_digest(test,digest_hex)
    except Exception: return False
def create_token(user_id:int)->str:
    exp=datetime.now(timezone.utc)+timedelta(hours=settings.jwt_expiry_hours)
    return jwt.encode({'sub':str(user_id),'exp':exp},settings.jwt_secret,algorithm='HS256')
