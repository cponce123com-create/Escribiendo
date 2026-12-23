package com.editorialnoparatodos.escribiendo;

import android.net.Uri;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeManuscriptReaderPlugin.class);
        super.onCreate(savedInstanceState);

        String serverUrl = getBridge().getServerUrl();
        String host = serverUrl == null ? null : Uri.parse(serverUrl).getHost();
        getBridge().getWebView().setDownloadListener(new FileDownloader(this, host));
    }
}
