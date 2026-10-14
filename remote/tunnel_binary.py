"""Install the pinned official GOST Linux binary after SHA256 verification."""
import hashlib
import io
import os
import pathlib
import platform
import tarfile
import urllib.request

VERSION='3.3.0'
ARTIFACTS={
    'x86_64':('amd64','676fb7f78d267b6ae73df719c0c7f2b565dde7147da935cfafbc1e1da558b6d5'),
    'aarch64':('arm64','d03699e3f385d4ff5dad68046712adfcc7515325a064d2ab046e0bece30f8f8f'),
}

def verified_binary(data,expected):
    if hashlib.sha256(data).hexdigest()!=expected:raise ValueError('GOST archive checksum mismatch')
    with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as archive:
        members=[member for member in archive.getmembers() if pathlib.PurePosixPath(member.name).name=='gost']
        if len(members)!=1 or not members[0].isfile() or not 0<members[0].size<=100*1024*1024:raise ValueError('Invalid GOST binary archive')
        return archive.extractfile(members[0]).read()

def install(destination=pathlib.Path('/usr/local/bin/sorna-gost')):
    architecture=platform.machine()
    if architecture not in ARTIFACTS:raise ValueError('Unsupported GOST architecture')
    name,expected=ARTIFACTS[architecture]
    url=f'https://github.com/go-gost/gost/releases/download/v{VERSION}/gost_{VERSION}_linux_{name}.tar.gz'
    with urllib.request.urlopen(url,timeout=60) as response:data=response.read(100*1024*1024+1)
    if len(data)>100*1024*1024:raise ValueError('GOST archive exceeds size limit')
    binary=verified_binary(data,expected)
    temporary=destination.with_suffix('.sorna-tmp')
    try:
        with open(temporary,'wb') as file:file.write(binary);file.flush();os.fsync(file.fileno())
        temporary.chmod(0o755);temporary.replace(destination)
    finally:temporary.unlink(missing_ok=True)
    return str(destination)
