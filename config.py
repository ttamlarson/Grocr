import os
import secrets

class Settings:
    database_url = os.getenv('DATABASE_URL', 'sqlite:///./grocr.db')
    # Never ship a predictable signing key. Set JWT_SECRET explicitly for persistent deployments.
    jwt_secret = os.getenv('JWT_SECRET') or secrets.token_urlsafe(48)
    jwt_expiry_hours = int(os.getenv('JWT_EXPIRY_HOURS', '168'))
    cors_origins = [x.strip() for x in os.getenv('CORS_ORIGINS', 'http://localhost:8080,http://127.0.0.1:8080').split(',') if x.strip()]
    app_name = 'Grocr API'

settings = Settings()
