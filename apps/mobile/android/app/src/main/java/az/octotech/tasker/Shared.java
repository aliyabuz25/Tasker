package az.octotech.tasker;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** What the app and its widgets share: the session and what the app saw last. Private to the app and left out of backups. */
final class Shared {
    private Shared() {}

    static SharedPreferences store(Context c) { return c.getSharedPreferences("tasker", Context.MODE_PRIVATE); }

    /** Not on the main thread. */
    static String call(Context c, String method, String path, String body) throws IOException {
        String token = store(c).getString("token", "");
        if (token.isEmpty()) throw new IOException("signed out");
        HttpURLConnection h = (HttpURLConnection) new URL(store(c).getString("api", "https://tasker.octotech.az") + path).openConnection();
        try {
            h.setConnectTimeout(8000);
            h.setReadTimeout(8000);
            h.setRequestMethod(method);
            h.setRequestProperty("authorization", "Bearer " + token);
            if (body != null) {
                h.setDoOutput(true);
                h.setRequestProperty("content-type", "application/json");
                h.getOutputStream().write(body.getBytes(StandardCharsets.UTF_8));
            }
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            try (InputStream in = h.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] b = new byte[8192];
                for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
                return new String(out.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally {
            h.disconnect();
        }
    }
}
