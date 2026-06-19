import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const imageUrl = searchParams.get("url");
  const requestedFilename = searchParams.get("filename");

  if (!imageUrl) {
    return NextResponse.json({ error: "URL tidak ditemukan" }, { status: 400 });
  }

  // Log URL yang diterima agar mudah debug di server console
  console.log("[download-proxy] requested URL:", imageUrl);

  // Validasi dasar: hanya izinkan HTTPS untuk keamanan (tidak perlu whitelist ketat
  // karena ini server-side proxy yang hanya bisa dipanggil dari client kita sendiri)
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    return NextResponse.json({ error: "URL tidak valid" }, { status: 400 });
  }

  if (parsedUrl.protocol !== "https:") {
    return NextResponse.json(
      { error: "Hanya URL HTTPS yang diizinkan" },
      { status: 400 },
    );
  }

  // Blokir akses ke internal/private network
  const hostname = parsedUrl.hostname;
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.startsWith("192.168.") ||
    hostname.startsWith("10.") ||
    hostname.endsWith(".local")
  ) {
    return NextResponse.json(
      { error: "Akses ke jaringan internal tidak diizinkan" },
      { status: 403 },
    );
  }

  try {
    const response = await fetch(imageUrl, {
      cache: "no-store",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        "Accept-Encoding": "gzip, deflate, br",
        Referer: "https://designai.unesa.dev/",
      },
    });

    if (!response.ok) {
      console.error(
        `[download-proxy] upstream returned ${response.status} for ${imageUrl}`,
      );
      return NextResponse.json(
        { error: `Gagal mengambil gambar dari server (${response.status})` },
        { status: response.status },
      );
    }

    // Pastikan response adalah gambar
    const contentType = response.headers.get("content-type") ?? "image/png";
    if (!contentType.startsWith("image/") && !contentType.startsWith("application/octet-stream")) {
      console.warn("[download-proxy] unexpected content-type:", contentType, "for", imageUrl);
    }

    const buffer = await response.arrayBuffer();

    // Tentukan nama file: pakai filename dari query param jika ada, fallback ke nama dari URL
    const urlPath = parsedUrl.pathname;
    const urlFileName = urlPath.split("/").pop() || "image.png";
    const fileName = requestedFilename || urlFileName;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[download-proxy] fetch error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat mengunduh gambar" },
      { status: 500 },
    );
  }
}
