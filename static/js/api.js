// HTTP istemcisi. Hata durumunda sunucunun Türkçe mesajıyla Error fırlatır.
export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function request(method, path, body, headers = {}) {
  let res;
  try {
    const raw = body instanceof Blob;
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined || raw ? headers : { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Sunucuya ulaşılamadı. Bağlantını kontrol et.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.detail || "Bir şeyler ters gitti.", res.status);
  return data;
}

export const get = (path, params) => {
  const q = new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== ""));
  return request("GET", path + (q.size ? `?${q}` : ""));
};
export const post = (path, body = {}) => request("POST", path, body);
export const put = (path, body = {}) => request("PUT", path, body);
export const patch = (path, body = {}) => request("PATCH", path, body);
export const del = (path, body) => request("DELETE", path, body);

/** Dosyayı yükler → {url,name,size,type}. onProgress(0..1) isteğe bağlı. */
export function upload(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name || "dosya"));
    xhr.responseType = "json";
    if (onProgress) xhr.upload.onprogress = e => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => xhr.status < 300 ? resolve(xhr.response) : reject(new ApiError(xhr.response?.detail || "Dosya yüklenemedi.", xhr.status));
    xhr.onerror = () => reject(new ApiError("Dosya yüklenemedi. Bağlantını kontrol et.", 0));
    xhr.send(file);
  });
}
