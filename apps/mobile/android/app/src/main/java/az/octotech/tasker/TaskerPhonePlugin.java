package az.octotech.tasker;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;

/** Speech, session and widgets for the web interface (apps/web/lib/native.ts). */
@CapacitorPlugin(name = "TaskerPhone", permissions = @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }))
public class TaskerPhonePlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer ear;
    private Intent ask;
    private final List<List<String>> done = new ArrayList<>();
    private List<String> now = new ArrayList<>();
    private PluginCall waiting;
    private boolean on;
    private long began;
    private int quick;   // stretches in a row that ended at once with nothing heard

    @PluginMethod
    public void session(PluginCall call) {
        call.resolve(new JSObject().put("token", Shared.store(getContext()).getString("token", "")));
    }

    @PluginMethod
    public void saveSession(PluginCall call) {
        String api = call.getString("api", "");
        Shared.store(getContext()).edit().putString("token", call.getString("token", "")).putString("api", api.startsWith("http") ? api : "https://tasker.octotech.az").apply();
        call.resolve();
    }

    @PluginMethod
    public void saveWidget(PluginCall call) {
        Shared.store(getContext()).edit().putString("widget", call.getString("json", "")).apply();
        TodayWidget.drawAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)));
        call.resolve();
    }

    // ── speech

    @PluginMethod
    public void listen(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) begin(call);
        else requestPermissionForAlias("microphone", call, "microphoneAnswered");
    }

    @PermissionCallback
    private void microphoneAnswered(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) begin(call);
        else call.reject("denied", "denied");
    }

    private void begin(PluginCall call) {
        main.post(() -> {
            close();
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) { call.reject("audio-capture", "audio"); return; }
            done.clear();
            now = new ArrayList<>();
            ask = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("lang", "az-AZ"))
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
            ArrayList<String> words = new ArrayList<>();
            JSArray names = call.getArray("words", new JSArray());
            for (int i = 0; i < names.length() && i < 100; i++) words.add(names.optString(i));
            if (android.os.Build.VERSION.SDK_INT >= 33) ask.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, words);
            ear = SpeechRecognizer.createSpeechRecognizer(getContext());
            ear.setRecognitionListener(new Listener());
            on = true;
            quick = 0;
            hearOn();
            call.resolve();
        });
    }

    @PluginMethod
    public void endListening(PluginCall call) {
        main.post(() -> {
            if (!on || !call.getBoolean("keep", false)) { close(); call.resolve(); return; }
            waiting = call;
            ear.stopListening();
            main.postDelayed(() -> { if (waiting == call) finish(null); }, 1800);   // the last words arrive within a moment
        });
    }

    private void tell(boolean last) {
        JSArray parts = new JSArray();
        for (List<String> p : done) parts.put(new JSArray(p));
        if (!now.isEmpty()) parts.put(new JSArray(now));
        if (parts.length() > 0) notifyListeners("speech", new JSObject().put("parts", parts).put("final", last));
    }

    private void finish(String error) {
        if (!now.isEmpty()) { done.add(now); now = new ArrayList<>(); }
        tell(true);
        PluginCall answer = waiting;
        waiting = null;
        close();
        if (answer != null) answer.resolve();
        JSObject end = new JSObject();
        if (error != null) end.put("error", error);
        notifyListeners("speechEnd", end);
    }

    private void close() {
        on = false;
        if (ear != null) { ear.cancel(); ear.destroy(); ear = null; }
        if (waiting != null) { waiting.resolve(); waiting = null; }
    }

    /** Android ends a stretch at every pause; the next one starts at once and the text goes on. */
    private void stretchOver() {
        quick = now.isEmpty() && android.os.SystemClock.elapsedRealtime() - began < 1000 ? quick + 1 : 0;
        if (!now.isEmpty()) { done.add(now); now = new ArrayList<>(); tell(false); }
        if (waiting != null) finish(null);
        else if (quick >= 5) finish("audio-capture");
        else {
            SpeechRecognizer mine = ear;
            main.postDelayed(() -> { if (on && ear == mine && waiting == null) hearOn(); }, 120);
        }
    }

    private void hearOn() {
        began = android.os.SystemClock.elapsedRealtime();
        ear.startListening(ask);
    }

    @Override
    protected void handleOnDestroy() { main.post(this::close); }

    private class Listener implements RecognitionListener {
        private void hear(Bundle b) {
            ArrayList<String> all = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (all == null) return;
            List<String> list = new ArrayList<>();
            for (String s : all) if (s != null && !s.trim().isEmpty() && !list.contains(s)) list.add(s);
            if (!list.isEmpty()) now = list;
        }
        @Override public void onPartialResults(Bundle b) { if (on) { hear(b); tell(false); } }
        @Override public void onResults(Bundle b) { if (on) { hear(b); stretchOver(); } }
        @Override public void onError(int code) {
            if (!on) return;
            switch (code) {
                case SpeechRecognizer.ERROR_NO_MATCH: case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: case SpeechRecognizer.ERROR_CLIENT: stretchOver(); break;
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: finish("not-allowed"); break;
                case SpeechRecognizer.ERROR_NETWORK: case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: case SpeechRecognizer.ERROR_SERVER: finish("network"); break;
                case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED: case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE: finish("language-not-supported"); break;
                default: finish("audio-capture");
            }
        }
        @Override public void onReadyForSpeech(Bundle b) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float v) { if (on) notifyListeners("level", new JSObject().put("level", Math.max(0, Math.min(1, (v + 1) / 10.0)))); }
        @Override public void onBufferReceived(byte[] b) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int t, Bundle b) {}
    }
}
