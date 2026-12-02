package com.asuna.control;

import android.annotation.TargetApi;
import android.app.Activity;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.webkit.JavaScriptReplyProxy;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

@TargetApi(28)
final class PanelBiometria {
    private static final String LOGIN = "https://panel.64-205-78-51.sslip.io/api/login";
    private static final String ALIAS = "asuna_panel_biometria";
    private final Activity activity;
    private final SharedPreferences preferencias;
    private CancellationSignal operacion;

    PanelBiometria(Activity activity) {
        this.activity = activity;
        preferencias = activity.getSharedPreferences(ALIAS, Activity.MODE_PRIVATE);
    }

    void recibir(String mensaje, JavaScriptReplyProxy respuesta) {
        try {
            JSONObject solicitud = new JSONObject(mensaje);
            switch (solicitud.getString("accion")) {
                case "estado":
                    responder(respuesta, "disponible", disponible(), "guardado", preferencias.contains("cifrado"));
                    break;
                case "quitar":
                    cancelar();
                    borrar();
                    responder(respuesta, "ok", true);
                    break;
                case "activar":
                    autenticar(solicitud.getString("clave"), respuesta);
                    break;
                case "entrar":
                    autenticar(null, respuesta);
                    break;
                default:
                    responder(respuesta, "error", "Acción desconocida.");
            }
        } catch (Exception e) {
            responder(respuesta, "error", "No se pudo configurar la huella. Puedes entrar con tu clave.");
        }
    }

    @SuppressWarnings("deprecation")
    private boolean disponible() {
        if (Build.VERSION.SDK_INT >= 30) {
            return activity.getSystemService(BiometricManager.class)
                    .canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                    == BiometricManager.BIOMETRIC_SUCCESS;
        }
        android.hardware.fingerprint.FingerprintManager huella =
                activity.getSystemService(android.hardware.fingerprint.FingerprintManager.class);
        return huella != null && huella.isHardwareDetected() && huella.hasEnrolledFingerprints();
    }

    private KeyStore almacen() throws Exception {
        KeyStore almacen = KeyStore.getInstance("AndroidKeyStore");
        almacen.load(null);
        return almacen;
    }

    private void borrar() throws Exception {
        preferencias.edit().clear().commit();
        almacen().deleteEntry(ALIAS);
    }

    private void autenticar(String clave, JavaScriptReplyProxy respuesta) throws Exception {
        if (operacion != null) {
            responder(respuesta, "error", "Ya hay una verificación en curso.");
            return;
        }
        if (!disponible()) {
            responder(respuesta, "error", "Registra una huella en Android o entra con tu clave.");
            return;
        }

        boolean activar = clave != null;
        Cipher cifrador = Cipher.getInstance("AES/GCM/NoPadding");
        if (activar) {
            borrar();
            KeyGenerator generador = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generador.init(new KeyGenParameterSpec.Builder(ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setUserAuthenticationRequired(true)
                    .setInvalidatedByBiometricEnrollment(true)
                    .build());
            cifrador.init(Cipher.ENCRYPT_MODE, generador.generateKey());
        } else {
            SecretKey llave = (SecretKey) almacen().getKey(ALIAS, null);
            if (llave == null || !preferencias.contains("cifrado")) {
                borrar();
                responder(respuesta, "error", "Escribe tu clave para volver a activar la huella.");
                return;
            }
            try {
                cifrador.init(Cipher.DECRYPT_MODE, llave, new GCMParameterSpec(128, leer("iv")));
            } catch (KeyPermanentlyInvalidatedException e) {
                borrar();
                responder(respuesta, "error", "La huella cambió. Escribe tu clave para activarla de nuevo.");
                return;
            }
        }

        CancellationSignal solicitud = new CancellationSignal();
        BiometricPrompt.Builder dialogo = new BiometricPrompt.Builder(activity)
                .setTitle(activar ? "Activar huella para Asuna" : "Entrar a Asuna Control")
                .setNegativeButton("Usar clave", activity.getMainExecutor(), (d, cual) -> solicitud.cancel());
        if (Build.VERSION.SDK_INT >= 30) {
            dialogo.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        }
        operacion = solicitud;
        try {
            dialogo.build().authenticate(new BiometricPrompt.CryptoObject(cifrador), solicitud,
                    activity.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationError(int codigo, CharSequence detalle) {
                    if (operacion == solicitud) operacion = null;
                    responder(respuesta, "error", "No se confirmó la huella. Puedes entrar con tu clave.");
                }

                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult resultado) {
                    if (solicitud.isCanceled()) return;
                    try {
                        Cipher autorizado = resultado.getCryptoObject().getCipher();
                        if (activar) {
                            byte[] texto = clave.getBytes(StandardCharsets.UTF_8);
                            try {
                                boolean guardado = preferencias.edit()
                                        .putString("iv", codificar(autorizado.getIV()))
                                        .putString("cifrado", codificar(autorizado.doFinal(texto))).commit();
                                if (!guardado) throw new IllegalStateException();
                            } finally {
                                Arrays.fill(texto, (byte) 0);
                            }
                            operacion = null;
                            responder(respuesta, "ok", true);
                        } else {
                            byte[] texto = autorizado.doFinal(leer("cifrado"));
                            new Thread(() -> iniciarSesion(texto, solicitud, respuesta), "AsunaLogin").start();
                        }
                    } catch (Exception e) {
                        operacion = null;
                        responder(respuesta, "error", "No se pudo usar la huella. Puedes entrar con tu clave.");
                    }
                }
            });
        } catch (RuntimeException e) {
            operacion = null;
            throw e;
        }
    }

    private void iniciarSesion(byte[] clave, CancellationSignal solicitud, JavaScriptReplyProxy respuesta) {
        String token = null;
        String error = "No pude conectar con el bot. Intenta de nuevo.";
        int estado = 0;
        HttpsURLConnection conexion = null;
        try {
            byte[] cuerpo = new JSONObject().put("clave", new String(clave, StandardCharsets.UTF_8))
                    .toString().getBytes(StandardCharsets.UTF_8);
            try {
                conexion = (HttpsURLConnection) new URL(LOGIN).openConnection();
                conexion.setInstanceFollowRedirects(false);
                conexion.setConnectTimeout(15000);
                conexion.setReadTimeout(15000);
                conexion.setRequestMethod("POST");
                conexion.setRequestProperty("Content-Type", "application/json");
                conexion.setDoOutput(true);
                try (OutputStream salida = conexion.getOutputStream()) {
                    salida.write(cuerpo);
                }
            } finally {
                Arrays.fill(cuerpo, (byte) 0);
            }
            estado = conexion.getResponseCode();
            if (estado == 200) {
                try (InputStream entrada = conexion.getInputStream()) {
                    ByteArrayOutputStream datos = new ByteArrayOutputStream();
                    byte[] bloque = new byte[1024];
                    int leidos;
                    while ((leidos = entrada.read(bloque)) != -1) {
                        if (datos.size() + leidos > 16384) throw new IllegalStateException();
                        datos.write(bloque, 0, leidos);
                    }
                    token = new JSONObject(new String(datos.toByteArray(), StandardCharsets.UTF_8))
                            .getString("token");
                }
            } else if (estado == 401) {
                error = "La clave guardada ya no funciona. Escribe la nueva para activar la huella.";
            } else {
                error = "El bot no pudo iniciar la sesión. Intenta de nuevo.";
            }
        } catch (Exception e) {
            // Mantén el acceso biométrico si falla temporalmente la conexión.
        } finally {
            Arrays.fill(clave, (byte) 0);
            if (conexion != null) conexion.disconnect();
        }
        final String tokenFinal = token;
        final String errorFinal = error;
        final int estadoFinal = estado;
        activity.runOnUiThread(() -> {
            if (operacion == solicitud) operacion = null;
            if (solicitud.isCanceled() || activity.isDestroyed()) return;
            if (tokenFinal != null && !tokenFinal.isEmpty()) responder(respuesta, "token", tokenFinal);
            else responder(respuesta, "error", errorFinal, "estado", estadoFinal);
        });
    }

    void cancelar() {
        if (operacion != null) operacion.cancel();
    }

    private byte[] leer(String nombre) {
        return Base64.decode(preferencias.getString(nombre, ""), Base64.NO_WRAP);
    }

    private static String codificar(byte[] bytes) {
        return Base64.encodeToString(bytes, Base64.NO_WRAP);
    }

    private static void responder(JavaScriptReplyProxy respuesta, Object... campos) {
        JSONObject datos = new JSONObject();
        try {
            for (int i = 0; i < campos.length; i += 2) {
                datos.put((String) campos[i], campos[i + 1]);
            }
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
        respuesta.postMessage(datos.toString());
    }
}
