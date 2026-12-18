package com.asuna.misub;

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

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

// 👆 Entrar con huella: guarda el número + la contraseña del dueño CIFRADOS con una llave del celular que solo
// se abre con su huella (Android Keystore). La página (asunabot.com/misub) habla con esto por "MiSubHuella":
//   estado → { disponible, guardado } · activar { secreto } → { ok } · entrar → { secreto } · quitar → { ok }
@TargetApi(28)
final class Huella {
    private static final String ALIAS = "misub_huella";
    private final Activity activity;
    private final SharedPreferences preferencias;
    private CancellationSignal operacion;

    Huella(Activity activity) {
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
                    autenticar(solicitud.getString("secreto"), respuesta);
                    break;
                case "entrar":
                    autenticar(null, respuesta);
                    break;
                default:
                    responder(respuesta, "error", "Acción desconocida.");
            }
        } catch (Exception e) {
            responder(respuesta, "error", "No se pudo usar la huella. Entra con tu contraseña.");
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

    private void autenticar(String secreto, JavaScriptReplyProxy respuesta) throws Exception {
        if (operacion != null) {
            responder(respuesta, "error", "Ya hay una verificación en curso.");
            return;
        }
        if (!disponible()) {
            responder(respuesta, "error", "Registra una huella en tu celular o entra con tu contraseña.");
            return;
        }

        boolean activar = secreto != null;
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
                responder(respuesta, "error", "Entra con tu contraseña para activar la huella.", "borrada", true);
                return;
            }
            try {
                cifrador.init(Cipher.DECRYPT_MODE, llave, new GCMParameterSpec(128, leer("iv")));
            } catch (KeyPermanentlyInvalidatedException e) {
                borrar();
                responder(respuesta, "error", "Tus huellas cambiaron. Entra con tu contraseña y actívala de nuevo.", "borrada", true);
                return;
            }
        }

        CancellationSignal solicitud = new CancellationSignal();
        BiometricPrompt.Builder dialogo = new BiometricPrompt.Builder(activity)
                .setTitle(activar ? "Activar huella para Mi Sub-Bot" : "Entrar a Mi Sub-Bot")
                .setNegativeButton("Usar contraseña", activity.getMainExecutor(), (d, cual) -> solicitud.cancel());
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
                    responder(respuesta, "error", "No se confirmó la huella. Entra con tu contraseña.");
                }

                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult resultado) {
                    operacion = null;
                    if (solicitud.isCanceled()) return;
                    try {
                        Cipher autorizado = resultado.getCryptoObject().getCipher();
                        if (activar) {
                            byte[] texto = secreto.getBytes(StandardCharsets.UTF_8);
                            try {
                                boolean guardado = preferencias.edit()
                                        .putString("iv", codificar(autorizado.getIV()))
                                        .putString("cifrado", codificar(autorizado.doFinal(texto))).commit();
                                if (!guardado) throw new IllegalStateException();
                            } finally {
                                Arrays.fill(texto, (byte) 0);
                            }
                            responder(respuesta, "ok", true);
                        } else {
                            byte[] texto = autorizado.doFinal(leer("cifrado"));
                            String valor = new String(texto, StandardCharsets.UTF_8);
                            Arrays.fill(texto, (byte) 0);
                            responder(respuesta, "secreto", valor);
                        }
                    } catch (Exception e) {
                        responder(respuesta, "error", "No se pudo usar la huella. Entra con tu contraseña.");
                    }
                }
            });
        } catch (RuntimeException e) {
            operacion = null;
            throw e;
        }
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
