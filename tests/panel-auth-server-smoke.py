"""Exercise the installed HTTP auth flow with a temporary password, then restore."""
import http.client
import json
import secrets
import sys

sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as plane

def request(path,data,cookie=None):
    connection=http.client.HTTPConnection('127.0.0.1',8091,timeout=30)
    try:
        headers={'Content-Type':'application/json'}
        if cookie:headers['Cookie']=cookie
        connection.request('POST',path,json.dumps(data),headers)
        response=connection.getresponse();body=json.loads(response.read())
        return response.status,body,response.getheader('Set-Cookie','')
    finally:connection.close()

def main():
    previous=plane.load('auth.json');password=secrets.token_urlsafe(32);cookie=None
    try:
        plane.rpc('updatePanelAccess',[{},password])
        if request('/api/rpc',{'method':'getServers','args':[]})[0]!=401:raise RuntimeError('Unauthenticated request was accepted')
        if request('/api/login',{'username':previous['username'],'password':'incorrect-test-password'})[0]!=401:raise RuntimeError('Incorrect password was accepted')
        status,body,header=request('/api/login',{'username':previous['username'],'password':password})
        if status!=200 or not body.get('ok') or 'HttpOnly' not in header or 'SameSite=Strict' not in header:raise RuntimeError('Login/session cookie validation failed')
        cookie=header.split(';',1)[0]
        status,body,_=request('/api/rpc',{'method':'getServers','args':[]},cookie)
        if status!=200 or not body.get('result'):raise RuntimeError('Authenticated server inventory failed')
        status,body,cleared=request('/api/logout',{},cookie)
        if status!=200 or not body.get('ok') or 'Max-Age=0' not in cleared:raise RuntimeError('Server logout failed')
        if request('/api/rpc',{'method':'getServers','args':[]},cookie)[0]!=401:raise RuntimeError('Logged out cookie can be replayed')
        status,body,header=request('/api/login',{'username':previous['username'],'password':password})
        if status!=200 or not body.get('ok'):raise RuntimeError('Login after logout failed')
        cookie=header.split(';',1)[0]
    finally:
        plane.save('auth.json',previous)
    if cookie and request('/api/rpc',{'method':'getServers','args':[]},cookie)[0]!=401:raise RuntimeError('Temporary session survived credential restoration')
    print(json.dumps({'result':'PASS','unauthenticatedRequestRejected':True,'incorrectPasswordRejected':True,'authenticatedInventory':True,'logoutReplayRejected':True,'temporarySessionRevoked':True,'originalCredentialsRestored':True,'scope':'installed control-plane HTTP on server loopback; browser UI not tested'}))

if __name__=='__main__':main()
