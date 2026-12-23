package com.editorialnoparatodos.escribiendo;

import android.app.DownloadManager;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.widget.Toast;

/**
 * Descargas de la web dentro de la app.
 *
 * Un WebView ignora las descargas si nadie las atiende: el botón parecía no
 * hacer nada. Se entregan al gestor de Android, que las muestra en las
 * notificaciones y las guarda en Descargas.
 */
final class FileDownloader implements DownloadListener {
    private final Context context;
    private final String allowedHost;

    FileDownloader(Context context, String allowedHost) {
        this.context = context;
        this.allowedHost = allowedHost;
    }

    @Override
    public void onDownloadStart(
            String url,
            String userAgent,
            String contentDisposition,
            String mimeType,
            long contentLength) {
        Uri uri = Uri.parse(url);

        // La cookie de sesión solo viaja a la propia web y siempre cifrada.
        if (!"https".equals(uri.getScheme())
                || allowedHost == null
                || !allowedHost.equalsIgnoreCase(uri.getHost())) {
            show("Esta descarga no se puede abrir desde la app.");
            return;
        }

        try {
            String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
            DownloadManager.Request request = new DownloadManager.Request(uri);
            String cookies = CookieManager.getInstance().getCookie(url);

            if (cookies != null) request.addRequestHeader("Cookie", cookies);
            if (userAgent != null) request.addRequestHeader("User-Agent", userAgent);
            request.setMimeType(mimeType);
            request.setTitle(fileName);
            request.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                request.setDestinationInExternalPublicDir(
                        Environment.DIRECTORY_DOWNLOADS, fileName);
            } else {
                // Antes de Android 10, la carpeta pública exige un permiso; la
                // de la app no, y el archivo se abre desde la notificación.
                request.setDestinationInExternalFilesDir(
                        context, Environment.DIRECTORY_DOWNLOADS, fileName);
            }

            DownloadManager manager =
                    (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
            manager.enqueue(request);
            show("Descargando " + fileName);
        } catch (RuntimeException error) {
            show("No se pudo iniciar la descarga. Prueba desde Chrome.");
        }
    }

    private void show(String message) {
        Toast.makeText(context, message, Toast.LENGTH_LONG).show();
    }
}
