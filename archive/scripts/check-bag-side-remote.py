"""Remote safety contract, no network or browser required."""
import io, json, unittest
from unittest.mock import patch
from bag_side_remote import verify_remote
SHA='a'*40
QA='https://qa-bag-side.barodaebi.pages.dev'
PREVIEW='https://abcd1234.barodaebi.pages.dev'
class Response(io.BytesIO):
    status=200
    headers={'X-Robots-Tag':'noindex, nofollow, noarchive'}
class RemoteGuard(unittest.TestCase):
    def test_rejected_addresses_never_connect(self):
        for base in ['https://survival-diary-archive.netlify.app','https://qa-preview--survival-diary-archive.netlify.app',
                     'https://example.com',PREVIEW+'.example.com',PREVIEW+':443',PREVIEW+'/bag-lab',
                     PREVIEW+'?test=1',PREVIEW+'#test',PREVIEW.replace('https','http'),PREVIEW.replace('https://','https://user@')]:
            with self.subTest(base=base),patch('pages_deploy.read_json') as connect:
                with self.assertRaises(ValueError):verify_remote(base,SHA)
                connect.assert_not_called()
        with self.assertRaises(ValueError):verify_remote(QA,None)
    def test_exact_sha_context_and_fixed_noindex(self):
        for base in [QA,PREVIEW]:
            meta={'provider':'cloudflare-pages','context':'preview','commit_ref':SHA}
            with patch('pages_deploy.read_json',return_value=meta):
                self.assertEqual(verify_remote(base,SHA),meta)
            for wrong in [{'context':'production'},{'commit_ref':'b'*40},{'provider':'netlify'}]:
                with patch('pages_deploy.read_json',return_value={**meta,**wrong}),self.assertRaises(ValueError):
                    verify_remote(base,SHA)
if __name__=='__main__':unittest.main()
