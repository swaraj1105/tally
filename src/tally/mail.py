"""Sends email through Brevo's HTTPS API. Free hosts often block SMTP ports, but not HTTPS."""

from __future__ import annotations

import json
import logging
import urllib.request
from typing import Callable

BREVO_URL = "https://api.brevo.com/v3/smtp/email"
log = logging.getLogger("tally.mail")

Mailer = Callable[[str, str, str], None]  # to, subject, plain text


def brevo_mailer(api_key: str, sender: str) -> Mailer:
    def send(to: str, subject: str, text: str) -> None:
        body = json.dumps({
            "sender": {"email": sender, "name": "Tally"},
            "to": [{"email": to}],
            "subject": subject,
            "textContent": text,
        }).encode()
        request = urllib.request.Request(
            BREVO_URL, data=body,
            headers={"api-key": api_key, "content-type": "application/json", "accept": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=15):
                pass
        except OSError as err:
            # The message holds a live reset link, so only the failure is logged, never the text.
            log.error("Could not send email: %s", err)

    return send
