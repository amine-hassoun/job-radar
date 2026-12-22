import os
import sys

from conftest import LONG_DESC

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))


def put(aws, source, ext_id, title, desc=LONG_DESC, similarity=0.2):
    item = aws.store.build_item(source=source, ext_id=ext_id, title=title, company="Co", location="Remote",
                                description=desc, url=f"https://x/{ext_id}", similarity=similarity)
    assert aws.store.put_new(item)


def test_reset_wipes_every_item(aws):
    import reset_data
    put(aws, "linkedin-extension", "11111", "DevOps Engineer")
    put(aws, "linkedin-extension", "33333", "SRE")
    keys = reset_data.all_keys(aws.store.TABLE)
    assert sorted(keys) == ["linkedin-extension#11111", "linkedin-extension#33333"]
    assert reset_data.wipe(aws.store.TABLE, keys) == 2
    assert reset_data.all_keys(aws.store.TABLE) == []
