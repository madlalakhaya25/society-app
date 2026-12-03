# Runs edge-tts trusting the certificate file in SSL_CERT_FILE as well. edge-tts only trusts its own certificate list (certifi),
# so behind a proxy that has its own certificate (the cloud sessions) it fails with "certificate verify failed".
import os
import sys

import certifi

ca = os.environ.get('SSL_CERT_FILE')
if ca and os.path.exists(ca):
    certifi.where = lambda: ca

from edge_tts.__main__ import main  # noqa: E402

sys.exit(main())
