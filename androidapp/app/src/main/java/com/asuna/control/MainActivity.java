package com.asuna.control;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.DownloadListener;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.util.Collections;

// App WebView: carga la página de Asuna Control a pantalla completa (sin barra de navegador).
public class MainActivity extends Activity {

    private WebView web;
    private PanelBiometria biometria;
    private static final String ORIGEN = "https://johandavidperez33-cmd.github.io";
    private static final String SITE = ORIGEN + "/asuna-control/";
    private static final String URL = SITE + "?apk=4";

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        // Permiso de micrófono (para las notas de voz)
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
        }

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);

        // Deja que la página use el micrófono dentro del WebView
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(new Runnable() {
                    public void run() { req.grant(req.getResources()); }
                });
            }
        });

        // Nuestra página se queda dentro; los links externos (descargar el APK nuevo) se abren afuera
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                String u = req.getUrl().toString();
                if (u.startsWith(SITE)) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl()));
                return true;
            }
        });

        // Descargas (APK de actualización) -> navegador/instalador del sistema
        web.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String ua, String cd, String mt, long len) {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            }
        });

        if (Build.VERSION.SDK_INT >= 28
                && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            biometria = new PanelBiometria(this);
            WebViewCompat.addWebMessageListener(web, "AsunaBiometria", Collections.singleton(ORIGEN),
                    (vista, mensaje, origen, principal, respuesta) -> {
                        if (principal && vista.getUrl() != null && vista.getUrl().startsWith(SITE)
                                && mensaje.getData() != null) {
                            biometria.recibir(mensaje.getData(), respuesta);
                        }
                    });
        }

        setContentView(web);
        web.loadUrl(URL);
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 28 && biometria != null) biometria.cancelar();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
