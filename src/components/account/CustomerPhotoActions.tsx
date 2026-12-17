import { useRef, useState, type ChangeEvent } from "react";
import { Camera, LoaderCircle, Trash2 } from "lucide-react";
import { isAxiosError } from "axios";
import { useAuth } from "../../context/AuthContext";
import api from "../../services/api";
import "./CustomerPhotoActions.css";

export default function CustomerPhotoActions() {
  const { user, refreshUser } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const hasPhoto = Boolean(user?.profileImage);

  async function updatePhoto(file?: File) {
    setError("");
    setNotice("");
    setBusy(file ? "upload" : "remove");
    try {
      let response;
      if (file) {
        const data = new FormData();
        data.append("file", file);
        response = await api.post("/auth/profile/photo", data, { timeout: 60000 });
      } else {
        response = await api.delete("/auth/profile/photo", { timeout: 60000 });
      }
      if (!response.data?.success) throw new Error(response.data?.message || "Unable to save your photo.");
      // The authenticated account is the source of truth for both avatars.
      await refreshUser();
      setNotice(file ? "Photo updated." : "Photo removed.");
    } catch (requestError) {
      setError(isAxiosError(requestError)
        ? requestError.response?.data?.message || "Unable to save your photo. Please try again."
        : requestError instanceof Error ? requestError.message : "Unable to save your photo.");
    } finally {
      setBusy(null);
    }
  }

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || busy) return;
    setError("");
    setNotice("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPG, PNG or WEBP image.");
      return;
    }
    if (file.size > 8 * 1024 * 1024 || file.size === 0) {
      setError("Choose an image smaller than 8 MB.");
      return;
    }
    void updatePhoto(file);
  }

  return (
    <div className="safar-photo-control" aria-label="Profile photo settings" aria-busy={!!busy}>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp"
        className="sr-only" tabIndex={-1} aria-label="Choose a profile photo" onChange={choosePhoto} disabled={!!busy} />
      <div className="safar-photo-actions">
        <button type="button" className="lgp-btn lgp-btn-ghost" disabled={!!busy}
          onClick={() => inputRef.current?.click()}>
          {busy === "upload" ? <LoaderCircle className="lgp-spin" aria-hidden="true" /> : <Camera aria-hidden="true" />}
          {busy === "upload" ? "Uploading..." : hasPhoto ? "Change photo" : "Upload photo"}
        </button>
        {hasPhoto && <button className="lgp-btn safar-photo-remove" type="button" disabled={!!busy}
          onClick={() => void updatePhoto()}>
          {busy === "remove" ? <LoaderCircle className="lgp-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
          {busy === "remove" ? "Removing..." : "Remove"}
        </button>}
      </div>
      <small>JPG, PNG or WEBP · Up to 8 MB</small>
      {error && <p className="safar-photo-error" role="alert">{error}</p>}
      {notice && <p className="safar-photo-notice" role="status">{notice}</p>}
    </div>
  );
}
