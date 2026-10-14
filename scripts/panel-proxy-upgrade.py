"""Narrow, idempotent upgrade of the owned Sorna API proxy block."""
import re

def upgraded_panel_proxy(text):
    marker='location /api/ {'
    if text.count(marker)!=1:raise ValueError('One owned API proxy block is required')
    start=text.index(marker);end=text.find('}',start)
    if end<0:raise ValueError('Incomplete API proxy block')
    block=text[start:end]
    if '{' in block[len(marker):]:raise ValueError('Nested API proxy block needs review')
    if block.count('proxy_pass http://127.0.0.1:8091;')!=1:raise ValueError('Unexpected API upstream')
    headers=re.findall(r'proxy_set_header\s+X-Real-IP\s+([^;]+);',block,re.I)
    if headers:
        if headers!=['$remote_addr']:raise ValueError('Existing client address header needs review')
        return text
    anchor='proxy_set_header X-Forwarded-Proto $scheme;'
    if block.count(anchor)!=1:raise ValueError('Expected owned API proxy settings were not found')
    return text[:start]+block.replace(anchor,anchor+' proxy_set_header X-Real-IP $remote_addr;')+text[end:]
