package com.asuna.control;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.URL;
import java.util.Arrays;
import java.util.HashSet;

import javax.net.ssl.HttpsURLConnection;

public final class Actualizador extends BroadcastReceiver {
    static final String APK = "https://github.com/johandavidperez33-cmd/asuna-control/releases/download/apk/AsunaControl.apk";
    private static final long MAX_APK = 25L * 1024 * 1024;
    private static boolean enCurso;
    private static Intent confirmacion;
    private static WeakReference<MainActivity> visible = new WeakReference<>(null);

    static void mostrar(MainActivity activity) {
        visible = new WeakReference<>(activity);
        confirmarSiVisible();
    }

    static void ocultar(MainActivity activity) {
        if (visible.get() == activity) visible.clear();
    }

    static void iniciar(MainActivity activity) {
        if (enCurso) {
            avisar(activity, "La actualización ya está en curso.");
            confirmarSiVisible();
            return;
        }
        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            activity.pedirPermisoDeActualizacion();
            return;
        }
        enCurso = true;
        Context app = activity.getApplicationContext();
        avisar(app, "Descargando la actualización de Asuna…");
        new Thread(() -> descargarEInstalar(app), "AsunaActualizacion").start();
    }

    private static void descargarEInstalar(Context app) {
        File archivo = null;
        try {
            archivo = File.createTempFile("asuna-actualizacion-", ".apk", app.getCacheDir());
            descargar(archivo);
            comprobar(app, archivo);
            instalar(app, archivo);
        } catch (Exception e) {
            String mensaje = e instanceof ActualizacionInvalida
                    ? e.getMessage() : "No se pudo instalar desde la app. Abriendo la descarga normal…";
            boolean plan2 = !(e instanceof ActualizacionInvalida);
            new Handler(Looper.getMainLooper()).post(() -> { terminar(app, mensaje); if (plan2) abrirDescarga(app); });
        } finally {
            if (archivo != null) archivo.delete();
        }
    }

    private static void descargar(File archivo) throws Exception {
        URL destino = new URL(APK);
        for (int saltos = 0; saltos < 5; saltos++) {
            if (!"https".equals(destino.getProtocol())
                    || !("github.com".equals(destino.getHost())
                    || "release-assets.githubusercontent.com".equals(destino.getHost())
                    || "objects.githubusercontent.com".equals(destino.getHost()))) {
                throw new ActualizacionInvalida("El servidor de actualización no es válido.");
            }
            HttpsURLConnection conexion = (HttpsURLConnection) destino.openConnection();
            try {
                conexion.setInstanceFollowRedirects(false);
                conexion.setConnectTimeout(15000);
                conexion.setReadTimeout(20000);
                conexion.setUseCaches(false);
                int codigo = conexion.getResponseCode();
                if (codigo == 301 || codigo == 302 || codigo == 303 || codigo == 307 || codigo == 308) {
                    String ubicacion = conexion.getHeaderField("Location");
                    if (ubicacion == null) throw new IllegalStateException();
                    destino = new URL(destino, ubicacion);
                    continue;
                }
                if (codigo != 200) {
                    throw new ActualizacionInvalida("El APK todavía no está disponible. Intenta de nuevo más tarde.");
                }
                try (InputStream entrada = conexion.getInputStream(); OutputStream salida = new FileOutputStream(archivo)) {
                    copiar(entrada, salida);
                }
                return;
            } finally {
                conexion.disconnect();
            }
        }
        throw new ActualizacionInvalida("No se encontró el APK de actualización.");
    }

    private static void copiar(InputStream entrada, OutputStream salida) throws Exception {
        long total = 0;
        byte[] bloque = new byte[32768];
        int leidos;
        while ((leidos = entrada.read(bloque)) != -1) {
            total += leidos;
            if (total > MAX_APK) throw new ActualizacionInvalida("El APK supera el tamaño permitido.");
            salida.write(bloque, 0, leidos);
        }
    }

    @SuppressWarnings("deprecation")
    private static void comprobar(Context app, File archivo) throws Exception {
        PackageManager gestor = app.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo actual = gestor.getPackageInfo(app.getPackageName(), flags);
        PackageInfo nueva = gestor.getPackageArchiveInfo(archivo.getAbsolutePath(), flags);
        if (nueva == null || !actual.packageName.equals(nueva.packageName)) {
            throw new ActualizacionInvalida("El archivo descargado no es un APK válido de Asuna.");
        }
        Signature[] firmaActual = firmas(actual);
        Signature[] firmaNueva = firmas(nueva);
        if (firmaActual.length == 0 || !new HashSet<>(Arrays.asList(firmaActual))
                .equals(new HashSet<>(Arrays.asList(firmaNueva)))) {
            throw new ActualizacionInvalida("La firma del APK no coincide con la de Asuna instalada.");
        }
        long versionActual = Build.VERSION.SDK_INT >= 28 ? actual.getLongVersionCode() : actual.versionCode;
        long versionNueva = Build.VERSION.SDK_INT >= 28 ? nueva.getLongVersionCode() : nueva.versionCode;
        if (versionNueva <= versionActual) {
            throw new ActualizacionInvalida("Todavía no hay un APK más reciente disponible.");
        }
    }

    @SuppressWarnings("deprecation")
    private static Signature[] firmas(PackageInfo paquete) {
        Signature[] firmas = Build.VERSION.SDK_INT >= 28
                ? (paquete.signingInfo == null ? null : paquete.signingInfo.getApkContentsSigners())
                : paquete.signatures;
        return firmas == null ? new Signature[0] : firmas;
    }

    private static void instalar(Context app, File archivo) throws Exception {
        PackageInstaller instalador = app.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams parametros = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        parametros.setAppPackageName(app.getPackageName());
        parametros.setSize(archivo.length());
        if (Build.VERSION.SDK_INT >= 31) {
            parametros.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        int id = instalador.createSession(parametros);
        try (PackageInstaller.Session sesion = instalador.openSession(id)) {
            try (InputStream entrada = new java.io.FileInputStream(archivo);
                 OutputStream salida = sesion.openWrite("base.apk", 0, archivo.length())) {
                copiar(entrada, salida);
                sesion.fsync(salida);
            }
            Intent callback = new Intent(app, Actualizador.class).setData(Uri.parse("asuna-update:" + id));
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
            sesion.commit(PendingIntent.getBroadcast(app, id, callback, flags).getIntentSender());
        } catch (Exception e) {
            instalador.abandonSession(id);
            throw e;
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent estado) {
        int codigo = estado.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (codigo == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            confirmacion = estado.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirmacion == null) {
                terminar(context, "Android no pudo abrir la confirmación de instalación.");
                return;
            }
            enCurso = true;
            confirmarSiVisible();
        } else if (codigo == PackageInstaller.STATUS_SUCCESS) {
            terminar(context, "Asuna se actualizó.");
        } else if (codigo == PackageInstaller.STATUS_FAILURE_ABORTED) {
            terminar(context, "Se canceló la actualización.");
        } else {
            terminar(context, "Este celular no dejó instalar desde la app. Abriendo la descarga normal…");
            abrirDescarga(context);
        }
    }

    private static void confirmarSiVisible() {
        MainActivity activity = visible.get();
        if (activity == null || confirmacion == null) return;
        Intent aviso = confirmacion;
        confirmacion = null;
        try {
            activity.startActivity(aviso);
        } catch (RuntimeException e) {
            terminar(activity, "Android no pudo abrir la confirmación de instalación.");
        }
    }

    // Plan B (Xiaomi, Huawei, Oppo… que bloquean el instalador interno): descarga el APK con el navegador
    // y Android lo instala encima como siempre. La app NO se borra ni pierde datos.
    static void abrirDescarga(Context context) {
        try {
            context.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(APK)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException e) {
            avisar(context, "Descarga la app nueva desde: " + APK);
        }
    }

    private static void terminar(Context context, String mensaje) {
        confirmacion = null;
        enCurso = false;
        avisar(context, mensaje);
    }

    private static void avisar(Context context, String mensaje) {
        Toast.makeText(context, mensaje, Toast.LENGTH_LONG).show();
    }

    private static final class ActualizacionInvalida extends Exception {
        ActualizacionInvalida(String mensaje) { super(mensaje); }
    }
}
