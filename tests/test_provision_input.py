import importlib.util,io,json,os,pathlib,subprocess,sys,unittest
from unittest.mock import patch

path=pathlib.Path(__file__).parents[1]/'remote/provision.py'
spec=importlib.util.spec_from_file_location('provision_input',path)
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class ProvisionInputTests(unittest.TestCase):
    def test_legacy_multiline_json_remains_supported(self):
        with patch.dict(os.environ,{},clear=True),patch.object(p.sys,'stdin',io.StringIO('{\n"name": "legacy"\n}')):
            self.assertEqual(p.read_provision_request(),{'name':'legacy'})
    def test_truncated_frame_is_rejected_before_provisioning(self):
        with patch.dict(os.environ,{'SORNA_PROVISION_INPUT':'json-line-v1'}),io.TextIOWrapper(io.BytesIO(b'{"name":"unfinished"}')) as stream,patch.object(p.sys,'stdin',stream):
            with self.assertRaisesRegex(ValueError,'Incomplete line-framed'):p.read_provision_request()
    def test_large_unicode_request_completes_without_stdin_eof(self):
        runner="import importlib.util,json;spec=importlib.util.spec_from_file_location('p',%r);p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);d=p.read_provision_request();print(json.dumps({'length':len(d['blob']),'name':d['name']}))" % str(path.resolve())
        child=subprocess.Popen([sys.executable,'-c',runner],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env={**os.environ,'SORNA_PROVISION_INPUT':'json-line-v1'})
        try:
            child.stdin.write((json.dumps({'blob':'x'*(2*1024*1024),'name':'سورنا'},ensure_ascii=False)+'\n').encode());child.stdin.flush()
            child.wait(timeout=10)
            self.assertEqual(child.returncode,0,child.stderr.read().decode())
            self.assertEqual(json.loads(child.stdout.read()),{'length':2*1024*1024,'name':'سورنا'})
        finally:
            if child.poll() is None:child.kill();child.wait(timeout=10)
            child.stdin.close();child.stdout.close();child.stderr.close()

if __name__=='__main__':unittest.main()
