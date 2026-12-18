package com.asuna.misub;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.webkit.DownloadListener;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.widget.Toast;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.util.Collections;

// 📱 Mi Sub-Bot: app WebView que abre la mini app de los dueños de sub-bots (asunabot.com/misub)
// a pantalla completa. UNA sola app para todos: cada dueño entra con su número y su clave.
// Toda la lógica vive en el bot (lib/miSub.js), así que cambiar la app no exige un APK nuevo.
public class MainActivity extends Activity {

    private WebView web;
    private Huella huella;
    private static final String ORIGEN = "https://asunabot.com";
    private static final String SITE = ORIGEN + "/misub";
    private static final String APK_CORTO = SITE + "/apk";
    private static final int PERMISO_INSTALAR = 2;
    private static final int ELEGIR_FOTO = 3;
    // 🖼️ La página pidió una foto (bienvenida/despedida): aquí se espera lo que elija la persona
    private ValueCallback<Uri[]> fotoPendiente;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // "MiSubBotApp": así el bot sabe que es la app instalada (activar el sub-bot solo se puede desde aquí)
        s.setUserAgentString(s.getUserAgentString() + " MiSubBotApp/" + BuildConfig.VERSION_CODE);

        // La mini app se queda dentro; cualquier otro enlace se abre afuera (navegador, WhatsApp…)
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                String u = req.getUrl().toString();
                // ⬆️ "Actualizar": se descarga e instala aquí mismo (Actualizador.java)
                if (req.isForMainFrame() && esApk(u)) { Actualizador.iniciar(MainActivity.this); return true; }
                if (u.startsWith(SITE)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl())); } catch (Exception e) { }
                return true;
            }
        });

        // 🖼️ Elegir una imagen (bienvenida/despedida personalizada): abre la galería del celular
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fotoPendiente != null) fotoPendiente.onReceiveValue(null);
                fotoPendiente = callback;
                try {
                    startActivityForResult(params.createIntent(), ELEGIR_FOTO);
                } catch (Exception e) {
                    fotoPendiente = null;
                    Toast.makeText(MainActivity.this, "No pude abrir la galería.", Toast.LENGTH_LONG).show();
                    return false;
                }
                return true;
            }
        });

        web.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String ua, String cd, String mt, long len) {
                if (esApk(url)) Actualizador.iniciar(MainActivity.this);
                else try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { }
            }
        });

        // 👆 Huella: la página le habla a "MiSubHuella" (solo desde asunabot.com/misub)
        if (Build.VERSION.SDK_INT >= 28
                && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            huella = new Huella(this);
            WebViewCompat.addWebMessageListener(web, "MiSubHuella", Collections.singleton(ORIGEN),
                    (vista, mensaje, origen, principal, respuesta) -> {
                        if (principal && vista.getUrl() != null && vista.getUrl().startsWith(SITE)
                                && mensaje.getData() != null) {
                            huella.recibir(mensaje.getData(), respuesta);
                        }
                    });
        }

        setContentView(web);
        if (state != null) web.restoreState(state);
        else web.loadUrl(SITE);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    private static boolean esApk(String u) {
        return u != null && (u.startsWith(APK_CORTO) || u.equals(Actualizador.APK));
    }

    @Override
    protected void onResume() {
        super.onResume();
        Actualizador.mostrar(this);
    }

    @Override
    protected void onPause() {
        Actualizador.ocultar(this);
        super.onPause();
    }

    @SuppressWarnings("deprecation")
    void pedirPermisoDeActualizacion() {
        Toast.makeText(this, "Activa el permiso para instalar actualizaciones de Mi Sub-Bot.", Toast.LENGTH_LONG).show();
        try {
            startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())), PERMISO_INSTALAR);
        } catch (android.content.ActivityNotFoundException e) {
            Toast.makeText(this, "Tu celular no deja activar este permiso desde la app.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onActivityResult(int solicitud, int resultado, Intent datos) {
        super.onActivityResult(solicitud, resultado, datos);
        if (solicitud == ELEGIR_FOTO) {
            if (fotoPendiente != null) fotoPendiente.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultado, datos));
            fotoPendiente = null;
            return;
        }
        if (solicitud == PERMISO_INSTALAR && Build.VERSION.SDK_INT >= 26
                && getPackageManager().canRequestPackageInstalls()) {
            Actualizador.iniciar(this);
        }
    }

    @Override
    protected void onDestroy() {
        if (huella != null) huella.cancelar();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
