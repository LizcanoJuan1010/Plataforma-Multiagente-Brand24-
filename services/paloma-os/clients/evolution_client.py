"""
PalomaOS - Cliente HTTP async para Evolution API.
Encapsula todas las operaciones de WhatsApp (instancias, mensajes, grupos, encuestas).
Usa un httpx.AsyncClient persistente para connection pooling.
"""
import httpx
from config import EVOLUTION_API_URL, EVOLUTION_API_KEY


class EvolutionAPIClient:
    """Cliente async para Evolution API v2 con connection pooling."""

    def __init__(self):
        self.base_url = EVOLUTION_API_URL.rstrip("/")
        self.headers = {"apikey": EVOLUTION_API_KEY, "Content-Type": "application/json"}
        self._client: httpx.AsyncClient | None = None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                base_url=self.base_url,
                headers=self.headers,
                timeout=30.0,
            )
        return self._client

    async def close(self):
        """Cleanup: cerrar el client persistente."""
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    # ---- Instance Management ----

    async def create_instance(self, instance_name: str) -> dict:
        client = self._get_client()
        resp = await client.post("/instance/create", json={
            "instanceName": instance_name,
            "integration": "WHATSAPP-BAILEYS",
            "qrcode": True,
            "rejectCall": False,
            "groupsIgnore": False,
            "alwaysOnline": False,
            "readMessages": False,
            "readStatus": False,
            "syncFullHistory": False,
        })
        resp.raise_for_status()
        return resp.json()

    async def connect_instance(self, instance_name: str) -> dict:
        client = self._get_client()
        resp = await client.get(f"/instance/connect/{instance_name}")
        resp.raise_for_status()
        return resp.json()

    async def get_connection_state(self, instance_name: str) -> dict:
        client = self._get_client()
        resp = await client.get(f"/instance/connectionState/{instance_name}")
        resp.raise_for_status()
        return resp.json()

    async def get_qr(self, instance_name: str) -> dict:
        client = self._get_client()
        resp = await client.get(f"/instance/connect/{instance_name}")
        resp.raise_for_status()
        return resp.json()

    async def logout_instance(self, instance_name: str) -> dict:
        client = self._get_client()
        resp = await client.delete(f"/instance/logout/{instance_name}")
        resp.raise_for_status()
        return resp.json()

    async def delete_instance(self, instance_name: str) -> dict:
        client = self._get_client()
        resp = await client.delete(f"/instance/delete/{instance_name}")
        resp.raise_for_status()
        return resp.json()

    async def fetch_instances(self) -> list:
        client = self._get_client()
        resp = await client.get("/instance/fetchInstances")
        resp.raise_for_status()
        return resp.json()

    # ---- Messaging ----

    async def send_text(self, instance_name: str, phone: str, message: str) -> dict:
        client = self._get_client()
        resp = await client.post(f"/message/sendText/{instance_name}", json={
            "number": phone,
            "text": message,
        })
        resp.raise_for_status()
        return resp.json()

    async def send_media(self, instance_name: str, phone: str, media_url: str,
                         caption: str = "", media_type: str = "image") -> dict:
        client = self._get_client()
        resp = await client.post(f"/message/sendMedia/{instance_name}", json={
            "number": phone,
            "mediatype": media_type,
            "media": media_url,
            "caption": caption,
        })
        resp.raise_for_status()
        return resp.json()

    async def send_poll(self, instance_name: str, recipient: str, question: str,
                        options: list[str], selectable_count: int = 1) -> dict:
        client = self._get_client()
        resp = await client.post(f"/message/sendPoll/{instance_name}", json={
            "number": recipient,
            "name": question,
            "values": options,
            "selectableCount": selectable_count,
        })
        resp.raise_for_status()
        return resp.json()

    async def send_buttons(self, instance_name: str, phone: str, title: str,
                           description: str, buttons: list[dict]) -> dict:
        client = self._get_client()
        resp = await client.post(f"/message/sendButtons/{instance_name}", json={
            "number": phone,
            "title": title,
            "description": description,
            "buttons": buttons,
        })
        resp.raise_for_status()
        return resp.json()

    async def send_contact(self, instance_name: str, phone: str,
                           contact_name: str, contact_phone: str) -> dict:
        client = self._get_client()
        resp = await client.post(f"/message/sendContact/{instance_name}", json={
            "number": phone,
            "contact": [{"fullName": contact_name, "wuid": contact_phone}],
        })
        resp.raise_for_status()
        return resp.json()

    async def send_location(self, instance_name: str, phone: str,
                            latitude: float, longitude: float, name: str = "") -> dict:
        client = self._get_client()
        resp = await client.post(f"/message/sendLocation/{instance_name}", json={
            "number": phone,
            "latitude": latitude,
            "longitude": longitude,
            "name": name,
        })
        resp.raise_for_status()
        return resp.json()

    # ---- Contacts ----

    async def check_number(self, instance_name: str, phone: str) -> dict:
        client = self._get_client()
        resp = await client.post(f"/chat/whatsappNumbers/{instance_name}", json={
            "numbers": [phone],
        })
        resp.raise_for_status()
        return resp.json()

    async def fetch_contacts(self, instance_name: str) -> list:
        client = self._get_client()
        resp = await client.post(f"/chat/findContacts/{instance_name}", json={})
        resp.raise_for_status()
        return resp.json()

    async def fetch_profile_picture(self, instance_name: str, phone: str) -> dict:
        client = self._get_client()
        resp = await client.post(f"/chat/fetchProfilePictureUrl/{instance_name}", json={
            "number": phone,
        })
        resp.raise_for_status()
        return resp.json()

    # ---- Groups ----

    async def get_groups(self, instance_name: str) -> list:
        client = self._get_client()
        resp = await client.get(f"/group/fetchAllGroups/{instance_name}")
        resp.raise_for_status()
        return resp.json()

    async def get_group_info(self, instance_name: str, group_jid: str) -> dict:
        client = self._get_client()
        resp = await client.get(f"/group/findGroupInfos/{instance_name}",
                                params={"groupJid": group_jid})
        resp.raise_for_status()
        return resp.json()

    async def get_group_members(self, instance_name: str, group_jid: str) -> list:
        client = self._get_client()
        resp = await client.get(f"/group/participants/{instance_name}",
                                params={"groupJid": group_jid})
        resp.raise_for_status()
        return resp.json()

    async def join_group(self, instance_name: str, invite_code: str) -> dict:
        client = self._get_client()
        resp = await client.post(f"/group/acceptInviteCode/{instance_name}", json={
            "inviteCode": invite_code,
        })
        resp.raise_for_status()
        return resp.json()

    # ---- Chat ----

    async def find_messages(self, instance_name: str, remote_jid: str,
                            limit: int = 50) -> list:
        client = self._get_client()
        resp = await client.post(f"/chat/findMessages/{instance_name}", json={
            "where": {"key": {"remoteJid": remote_jid}},
            "limit": limit,
        })
        resp.raise_for_status()
        return resp.json()

    async def mark_read(self, instance_name: str, remote_jid: str) -> dict:
        client = self._get_client()
        resp = await client.put(f"/chat/markMessageAsRead/{instance_name}", json={
            "readMessages": [{"remoteJid": remote_jid}],
        })
        resp.raise_for_status()
        return resp.json()

    # ---- Labels ----

    async def handle_label(self, instance_name: str, remote_jid: str,
                           label_id: str, action: str = "add") -> dict:
        client = self._get_client()
        resp = await client.put(f"/chat/handleLabel/{instance_name}", json={
            "number": remote_jid,
            "labelId": label_id,
            "action": action,
        })
        resp.raise_for_status()
        return resp.json()


# Singleton
evolution_client = EvolutionAPIClient()
