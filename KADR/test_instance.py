"""Windows launch regression tests using only a temporary profile lock."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from instance import acquire_or_raise


@unittest.skipUnless(os.name == 'nt', 'Windows file locking')
class LaunchTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / '.kadr-session.lock'
        self.host = path.parent / 'KadrHost.exe'
        self.owner = self.enterContext(path.open('a+b'))
        self.second = self.enterContext(path.open('a+b'))
        self.restore = self.enterContext(patch('instance.restore_player'))
        self.assertTrue(acquire_or_raise(self.owner, self.host))
        self.restore.assert_not_called()

    def test_second_launch_restores_without_taking_lock(self):
        self.restore.return_value = True
        self.assertFalse(acquire_or_raise(self.second, self.host))
        self.restore.assert_called_once_with(self.host)
        self.restore.return_value = False
        with self.assertRaises(ValueError):
            acquire_or_raise(self.second, self.host, attempts=1)

    def test_restore_when_window_appears_during_startup(self):
        self.restore.side_effect = [False, True]
        self.assertFalse(acquire_or_raise(self.second, self.host, attempts=2))
        self.assertEqual(self.restore.call_count, 2)

    def test_launch_when_previous_instance_finishes_closing(self):
        def finish_closing(host):
            self.owner.close()
            return False

        self.restore.side_effect = finish_closing
        self.assertTrue(acquire_or_raise(self.second, self.host, attempts=2))
        self.restore.assert_called_once_with(self.host)
