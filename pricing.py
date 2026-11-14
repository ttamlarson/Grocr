from datetime import datetime, timezone

def unit_price(price,size,unit):
    if not size or size<=0 or not unit: return None
    u=unit.lower().strip()
    factors={'g':1000,'kg':1,'ml':1000,'l':1,'each':1,'ea':1}
    if u not in factors: return None
    return round(price/(size/factors[u]),4)
def is_fresh(observed_at, hours=48):
    if observed_at.tzinfo is None: observed_at=observed_at.replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc)-observed_at).total_seconds() <= hours*3600
