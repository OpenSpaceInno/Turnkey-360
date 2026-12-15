package in.kanak.turnkey;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

/**
 * Native Android speech-to-text Capacitor plugin so DPR & Site Note dictation
 * works reliably inside Android System WebView (where window.SpeechRecognition is absent).
 */
@CapacitorPlugin(
    name = "KanakSpeech",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class KanakSpeechPlugin extends Plugin {
    private SpeechRecognizer activeRecognizer;

    @PluginMethod
    public void startDictation(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micPermissionCallback");
            return;
        }
        launchDictation(call);
    }

    @PermissionCallback
    private void micPermissionCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            launchDictation(call);
        } else {
            call.reject("Microphone permission is required for voice dictation.");
        }
    }

    private void launchDictation(PluginCall call) {
        String lang = call.getString("lang", "en-IN");
        String prompt = call.getString("prompt", "Speak your site update...");

        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, prompt);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);

        if (getContext() != null && intent.resolveActivity(getContext().getPackageManager()) != null) {
            startActivityForResult(call, intent, "onSpeechActivityResult");
            return;
        }

        if (getContext() != null && SpeechRecognizer.isRecognitionAvailable(getContext())) {
            launchInAppRecognizer(call, lang);
            return;
        }

        call.reject("Speech recognition service is not installed on this device.");
    }

    @ActivityCallback
    private void onSpeechActivityResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            ArrayList<String> matches = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            String transcript = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
            ret.put("transcript", transcript);
            ret.put("cancelled", false);
            call.resolve(ret);
            return;
        }
        ret.put("transcript", "");
        ret.put("cancelled", result.getResultCode() == Activity.RESULT_CANCELED);
        call.resolve(ret);
    }

    private void launchInAppRecognizer(PluginCall call, String lang) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Unable to access activity for voice recognition.");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                if (activeRecognizer != null) {
                    activeRecognizer.destroy();
                    activeRecognizer = null;
                }
                SpeechRecognizer recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                activeRecognizer = recognizer;

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);

                recognizer.setRecognitionListener(new RecognitionListener() {
                    private boolean finished = false;

                    private void cleanup() {
                        try {
                            recognizer.destroy();
                        } catch (Exception ignored) {}
                        if (activeRecognizer == recognizer) {
                            activeRecognizer = null;
                        }
                    }

                    @Override public void onReadyForSpeech(Bundle params) {}
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {}
                    @Override public void onPartialResults(Bundle partialResults) {}
                    @Override public void onEvent(int eventType, Bundle params) {}

                    @Override
                    public void onError(int error) {
                        if (finished) return;
                        finished = true;
                        cleanup();
                        if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                            JSObject ret = new JSObject();
                            ret.put("transcript", "");
                            ret.put("cancelled", false);
                            call.resolve(ret);
                        } else {
                            call.reject("Voice recognition error (" + error + "). Please speak clearly and try again.");
                        }
                    }

                    @Override
                    public void onResults(Bundle results) {
                        if (finished) return;
                        finished = true;
                        ArrayList<String> matches = results != null
                            ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                        String transcript = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                        cleanup();
                        JSObject ret = new JSObject();
                        ret.put("transcript", transcript);
                        ret.put("cancelled", false);
                        call.resolve(ret);
                    }
                });

                recognizer.startListening(intent);
            } catch (Exception e) {
                call.reject("Could not start microphone: " + e.getMessage());
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (activeRecognizer != null) {
            try {
                activeRecognizer.destroy();
            } catch (Exception ignored) {}
            activeRecognizer = null;
        }
        super.handleOnDestroy();
    }
}
