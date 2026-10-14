"""Real installed HTTP account CRUD; only a newly created test account is removed."""
import datetime
import http.client
import json
import secrets
import sys

sys.path.insert(0, '/usr/local/lib/sorna')
import control_plane as plane

def post(path, data, cookie=None):
    connection = http.client.HTTPConnection('127.0.0.1', 8091, timeout=120)
    try:
        headers = {'Content-Type': 'application/json'}
        if cookie: headers['Cookie'] = cookie
        connection.request('POST', path, json.dumps(data), headers)
        response = connection.getresponse()
        body = json.loads(response.read())
        if response.status != 200 or body.get('error'):
            raise RuntimeError('HTTP operation failed: ' + str(body.get('error', response.status)))
        return body, response.getheader('Set-Cookie', '').split(';', 1)[0]
    finally:
        connection.close()

def main():
    previous = plane.load('auth.json')
    password = secrets.token_urlsafe(32)
    identifier = None
    cookie = None
    def rpc(method, args):
        return post('/api/rpc', {'method': method, 'args': args}, cookie)[0]['result']
    try:
        plane.rpc('updatePanelAccess', [{}, password])
        _, cookie = post('/api/login', {'username': previous['username'], 'password': password})
        operation = secrets.token_hex(16)
        draft = {'name': 'Temporary HTTP CRUD smoke', 'protocols': ['vless-reality', 'wireguard'], 'webCreationOperation': operation}
        created = rpc('createClient', [draft])
        identifier = created['id']
        if rpc('createClient', [draft])['id'] != identifier:
            raise RuntimeError('Creation retry duplicated the account')
        if not created.get('inboundLinks') or not created.get('wireguardConfig'):
            raise RuntimeError('Generated profiles are missing')
        expiry = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=2)).isoformat()
        rpc('updateClient', [identifier, {'name': 'Edited HTTP smoke', 'notes': 'Temporary verification account', 'expiresAt': expiry, 'trafficLimitGb': 1}])
        edited = next(row for row in rpc('getClients', []) if row['id'] == identifier)
        if edited['name'] != 'Edited HTTP smoke' or edited['trafficLimitGb'] != 1 or not edited['expiresAt']:
            raise RuntimeError('Account edits were not persisted')
        rpc('resetClientTraffic', [identifier])
        rpc('deleteClient', [identifier])
        if any(row['id'] == identifier for row in rpc('getClients', [])):
            raise RuntimeError('Deleted account remains in inventory')
        if any(row.get('id') == identifier for row in plane.load('clients.json', [])):
            raise RuntimeError('Deleted account remains in stored configuration')
        identifier = None
    finally:
        try:
            if identifier: plane.rpc('deleteClient', [identifier])
        finally:
            plane.save('auth.json', previous)
    print(json.dumps({'result': 'PASS', 'scope': 'installed loopback HTTP account CRUD', 'createRetryIdempotent': True, 'profilesGenerated': True, 'editPersisted': True, 'usageReset': True, 'deletePersisted': True, 'originalCredentialsRestored': True}))

if __name__ == '__main__': main()
