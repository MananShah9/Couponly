import io
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from contextlib import closing
import router_ai
import server


class BackendTests(unittest.TestCase):
    def test_import_only_once(self):
        with tempfile.TemporaryDirectory() as name:
            path=Path(name)
            db=server.initialize(path)
            with closing(sqlite3.connect(db)) as con,con:
                con.execute("UPDATE wallet SET rev=2")
            (path/'preview.json').write_text('invalid')
            server.initialize(path)
            with closing(sqlite3.connect(db)) as con:
                self.assertEqual(con.execute('SELECT rev FROM wallet').fetchone(),(2,))

    def test_provider_requests(self):
        for provider in ['gemini','openai']:
            c=dict(provider=provider,key='dummy',model='gemini-4-carbon' if provider=='gemini' else 'test-model',
                   base='https://example.org/v1',level='medium')
            output=json.dumps({'coupons':[{'code':'TEST','url':'https://invented.example.com','value':'500'},{'code':'WRONG'}]})
            if provider=='gemini':
                response={'candidates':[{'content':{'parts':[{'thought':True,'text':'skip'},{'text':output}]}}]}
            else:
                response={'choices':[{'message':{'content':output}}]}
            with patch('router_ai.request.urlopen',return_value=io.BytesIO(json.dumps(response).encode())) as call:
                rows=router_ai.analyse(c,'coupon code TEST value Rs 500')
                req=call.call_args.args[0]
                body=json.loads(req.data)
                self.assertEqual(len(rows),1)
                self.assertEqual(rows[0]['url'],'')
                if provider=='gemini':
                    self.assertTrue(req.full_url.endswith('gemini-4-carbon:generateContent'))
                    self.assertEqual(body['generationConfig']['thinkingConfig']['thinkingLevel'],'MEDIUM')
                else:
                    self.assertEqual(req.full_url,'https://example.org/v1/chat/completions')
                    self.assertEqual(body['reasoning_effort'],'medium')


if __name__=='__main__':
    unittest.main()
