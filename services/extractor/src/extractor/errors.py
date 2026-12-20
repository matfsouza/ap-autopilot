class ExtractorError(Exception):
    status_code = 500
    code = "internal_error"

    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.message = message
        self.retryable = retryable


class UnsupportedMediaTypeError(ExtractorError):
    status_code = 415
    code = "unsupported_media_type"


class PayloadTooLargeError(ExtractorError):
    status_code = 413
    code = "payload_too_large"


class UnreadableDocumentError(ExtractorError):
    status_code = 422
    code = "unreadable_document"


class BadRequestError(ExtractorError):
    status_code = 400
    code = "bad_request"


class ProviderError(ExtractorError):
    status_code = 502
    code = "provider_error"
