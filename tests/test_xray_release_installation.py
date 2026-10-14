import hashlib,io,json,pathlib,sys,tempfile,unittest,zipfile
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
import provision as p

class XrayReleaseInstallation(unittest.TestCase):
    def test_rejected_configuration_and_failed_restart_preserve_active_config(self):
        for failure in ['validation','restart']:
            with self.subTest(failure=failure),tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'write') as write,patch.object(p,'unit',side_effect=RuntimeError('Restart rejected')) as unit:
                target=p.ROOT/'xray.json';original=json.dumps({'inbounds':[],'outbounds':[{'tag':'direct','protocol':'freedom'}]}).encode()
                target.write_bytes(original);(p.ROOT/'settings.json').write_text('{}')
                def run(args):
                    if '-test' in args:
                        self.assertEqual(target.read_bytes(),original)
                        if failure=='validation':raise RuntimeError('Configuration rejected')
                    return ''
                with patch.object(p,'run',side_effect=run) as command:
                    with self.assertRaisesRegex(RuntimeError,'rejected'):p.configure_xray({'mainServer':{'sshPort':22},'webPanel':{'port':18445},'ports':{}})
                self.assertEqual(target.read_bytes(),original);self.assertFalse(list(p.ROOT.glob('xray-install-*.json')))
                if failure=='validation':write.assert_not_called();unit.assert_not_called()
                else:command.assert_any_call(['systemctl','restart','sorna-xray'])

    def test_candidate_is_checked_before_replacing_and_failures_restore_files(self):
        for failure in [None,'version','replace']:
            with self.subTest(failure=failure),tempfile.TemporaryDirectory() as tmp:
                root=pathlib.Path(tmp);executable=root/'xray';original_path=pathlib.Path
                destinations=[executable,root/'geoip.dat',root/'geosite.dat']
                for target in destinations:target.write_bytes(b'old-'+target.name.encode())
                before={target:target.read_bytes() for target in destinations}
                stream=io.BytesIO()
                with zipfile.ZipFile(stream,'w') as archive:
                    for target in destinations:archive.writestr(target.name,b'new-'+target.name.encode())
                release=stream.getvalue();replace=p.os.replace;calls=[]
                def path_for(value):return executable if str(value)=='/usr/local/bin/xray' else original_path(value)
                def validate(args):
                    self.assertNotEqual(args[0],str(executable));self.assertEqual(args[1],'version')
                    self.assertEqual({target:target.read_bytes() for target in destinations},before)
                    if failure=='version':raise RuntimeError('Candidate rejected')
                def activate(source,target):
                    calls.append(target)
                    if failure=='replace' and len(calls)==2:raise OSError('Injected replacement failure')
                    replace(source,target)
                with patch.object(p,'ROOT',root),patch.object(p.pathlib,'Path',side_effect=path_for),patch.object(p.platform,'machine',return_value='x86_64'),patch.dict(p.XRAY_SHA256,{'x86_64':hashlib.sha256(release).hexdigest()}),patch.object(p,'download',return_value=release),patch.object(p,'run',side_effect=validate),patch.object(p.os,'replace',side_effect=activate):
                    if failure:
                        with self.assertRaises((RuntimeError,OSError)):p.fetch_xray()
                    else:p.fetch_xray()
                for target in destinations:self.assertEqual(target.read_bytes(),before[target] if failure else b'new-'+target.name.encode())
                self.assertFalse(list(root.glob('.*.sorna-*')))
