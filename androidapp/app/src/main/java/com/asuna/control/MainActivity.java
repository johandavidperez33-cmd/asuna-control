package com.asuna.control;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.widget.Toast;
import android.webkit.DownloadListener;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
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
    private static final int PERMISO_INSTALAR = 2;
    private static final int ELEGIR_ARCHIVO = 3;
    private ValueCallback<Uri[]> archivoPendiente;
    private static final String URL = SITE + "?apk=" + BuildConfig.VERSION_CODE;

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

            // Abre el selector de archivos del celular cuando la página tiene <input type="file">
            // (por ejemplo, para subir los videos del ayudante). Sin esto, tocar el botón no hace nada.
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (archivoPendiente != null) archivoPendiente.onReceiveValue(null);
                archivoPendiente = callback;
                Intent elegir;
                try {
                    elegir = params.createIntent();
                } catch (Exception e) {
                    elegir = new Intent(Intent.ACTION_GET_CONTENT);
                    elegir.addCategory(Intent.CATEGORY_OPENABLE);
                    elegir.setType("*/*");
                }
                try {
                    startActivityForResult(Intent.createChooser(elegir, "Elegir archivo"), ELEGIR_ARCHIVO);
                } catch (android.content.ActivityNotFoundException e) {
                    archivoPendiente = null;
                    Toast.makeText(MainActivity.this, "No hay una app para elegir archivos.", Toast.LENGTH_LONG).show();
                    return false;
                }
                return true;
            }
        });

        // La actualización oficial se instala en Android. Los demás enlaces externos se abren afuera.
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                String u = req.getUrl().toString();
                if (u.startsWith(SITE)) return false;
                if (req.isForMainFrame() && actualizarDesdePanel(u)) return true;
                startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl()));
                return true;
            }
        });

        // Las demás descargas se abren fuera del panel.
        web.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String ua, String cd, String mt, long len) {
                if (!actualizarDesdePanel(url)) startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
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

    private boolean actualizarDesdePanel(String destino) {
        if (!Actualizador.APK.equals(destino) || web.getUrl() == null || !web.getUrl().startsWith(SITE)) {
            return false;
        }
        Actualizador.iniciar(this);
        return true;
    }

    @Override
    protected void onResume() {
        super.onResume();
        Actualizador.mostrar(this);
        web.evaluateJavascript("typeof reanudarPanel === 'function' && reanudarPanel()", null);
    }

    @Override
    protected void onPause() {
        Actualizador.ocultar(this);
        super.onPause();
    }

    @Override
    protected void onStop() {
        web.evaluateJavascript("typeof bloquearPanel === 'function' && bloquearPanel()", null);
        super.onStop();
    }

    @SuppressWarnings("deprecation")
    void pedirPermisoDeActualizacion() {
        Toast.makeText(this, "Activa el permiso para instalar actualizaciones desde Asuna.", Toast.LENGTH_LONG).show();
        try {
            startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())), PERMISO_INSTALAR);
        } catch (android.content.ActivityNotFoundException e) {
            Toast.makeText(this, "El dispositivo no permite habilitar este permiso desde Asuna.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onActivityResult(int solicitud, int resultado, Intent datos) {
        super.onActivityResult(solicitud, resultado, datos);
        if (solicitud == ELEGIR_ARCHIVO) {
            if (archivoPendiente != null) {
                archivoPendiente.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultado, datos));
                archivoPendiente = null;
            }
            return;
        }
        if (solicitud == PERMISO_INSTALAR && Build.VERSION.SDK_INT >= 26
                && getPackageManager().canRequestPackageInstalls()) {
            Actualizador.iniciar(this);
        }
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
