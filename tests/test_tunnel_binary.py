import hashlib
import importlib.util
import io
import pathlib
import tarfile
import unittest

spec=importlib.util.spec_from_file_location('tunnel_binary',pathlib.Path(__file__).parents[1]/'remote/tunnel_binary.py')
binary=importlib.util.module_from_spec(spec);spec.loader.exec_module(binary)

class TunnelBinaryTests(unittest.TestCase):
    def test_archive_is_verified_before_reading_only_regular_binary(self):
        for symlink in [False,True]:
            buffer=io.BytesIO()
            with tarfile.open(fileobj=buffer,mode='w:gz') as archive:
                item=tarfile.TarInfo('gost');item.size=4
                if symlink:item.type=tarfile.SYMTYPE;item.linkname='/etc/shadow';item.size=0
                archive.addfile(item,None if symlink else io.BytesIO(b'test'))
            data=buffer.getvalue();digest=hashlib.sha256(data).hexdigest()
            with self.assertRaisesRegex(ValueError,'checksum'):binary.verified_binary(data,'0'*64)
            if symlink:
                with self.assertRaisesRegex(ValueError,'archive'):binary.verified_binary(data,digest)
            else:self.assertEqual(binary.verified_binary(data,digest),b'test')
