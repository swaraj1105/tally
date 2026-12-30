"""Asks the web app to send an email. Render's free plan blocks email ports, and the web host does not."""

from __future__ import annotations

import json
import logging
import urllib.request
from typing import Callable

log = logging.getLogger("tally.mail")

Mailer = Callable[[str, str, str], None]  # to, subject, plain text


def web_mailer(app_url: str, secret: str) -> Mailer:
    def send(to: str, subject: str, text: str) -> None:
        request = urllib.request.Request(
            f"{app_url}/mail",
            data=json.dumps({"to": to, "subject": subject, "text": text}).encode(),
            headers={"authorization": f"Bearer {secret}", "content-type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=20):
                pass
        except OSError as err:
            # The message holds a live reset link, so only the failure is logged, never the text.
            log.error("Could not send email: %s", err)

    return send
