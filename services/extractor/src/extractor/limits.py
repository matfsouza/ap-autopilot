from starlette.types import ASGIApp, Message, Receive, Scope, Send

from extractor.errors import PayloadTooLargeError

# Room for the multipart boundaries and headers around the file itself.
MULTIPART_OVERHEAD_BYTES = 64 * 1024


class BodySizeLimit:
    """Stops reading a request body once it passes the limit.

    Checking Content-Length alone is not enough: chunked uploads have none,
    and the multipart parser would spool the whole body to disk first.
    """

    def __init__(self, app: ASGIApp, max_body_bytes: int) -> None:
        self.app = app
        self.max_body_bytes = max_body_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_body_bytes:
                    raise PayloadTooLargeError("the upload is larger than the limit")
            return message

        await self.app(scope, limited_receive, send)
