import qrcode
import base64
from io import BytesIO
def generate_qr_code(data: str):
    qr = qrcode.make(data)
    buffer = BytesIO()
    qr.save(buffer, format="PNG")
    image_data = base64.b64encode(
        buffer.getvalue()
    ).decode("utf-8")
    return image_data