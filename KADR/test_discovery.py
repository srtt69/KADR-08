"""Offline checks for catalog routing. No credentials or network needed."""
import os
import unittest
from unittest.mock import patch, Mock

import catalogs
import music_sources


class CatalogTests(unittest.TestCase):
    @patch.dict(os.environ, {'KADR_SPOTIFY_TOKEN': ''})
    def test_share_link_sends_only_a_canonical_url(self):
        for kind in ('album','track'):
            url='https://open.spotify.com/intl-de/'+kind+'/'+'a'*22+'?si=private'
            get=Mock(return_value={'title':'Record','html':'<iframe></iframe>'})
            row=catalogs.search('spotify',url,'songs',get)[0]
            self.assertEqual(row['url'],'https://open.spotify.com/'+kind+'/'+'a'*22)
            self.assertTrue(row['indexOnly'])
            self.assertNotIn('private',get.call_args.args[0])
            self.assertNotIn('html',row)
        with self.assertRaises(ValueError):
            catalogs.search('spotify','test','songs',get)
        get.assert_called_once()

    @patch('catalogs.spotify_api')
    def test_metadata_only(self,api):
        song={'id':'A'*22,'name':'Pulse','artists':[{'name':'Signal'}],'duration_ms':73000}
        api.return_value={'tracks':{'items':[song]}}
        row=catalogs.search('spotify','Pulse','songs',None)[0]
        self.assertIn('type=track',api.call_args.args[0])
        self.assertEqual(row['seconds'],73)
        self.assertTrue(row['indexOnly'])
        api.return_value={'items':[song],'next':None}
        self.assertEqual(catalogs.search('spotify','B'*22,'album',None)[0]['title'],'Pulse')
        with self.assertRaises(ValueError):
            catalogs.search('spotify','../invalid','album',None)
        with self.assertRaises(ValueError):
            music_sources.resolve({'provider':'spotify','id':song['id']},None,None)

    @patch('ytmusicapi.YTMusic')
    def test_station_uses_one_seed_and_filters_duplicates(self,client):
        seed='abcdefghijk'
        song={'videoId':'12345678901','title':'Example'}
        client.return_value.get_watch_playlist.return_value={'tracks':[
            {'videoId':seed,'title':'Seed'},song,song,{'videoId':'bad','title':'Bad'}]}
        rows=music_sources.radio({'id':seed})
        self.assertEqual([r['id'] for r in rows],[song['videoId']])
        client.return_value.search.assert_not_called()
        client.return_value.get_watch_playlist.assert_called_once_with(videoId=seed,radio=True,limit=24)
