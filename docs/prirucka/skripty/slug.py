import re
def slug(t):
    t=t.strip().lower()
    t=re.sub(r'[^\w\- ]','',t)
    return t.replace(' ','-')
