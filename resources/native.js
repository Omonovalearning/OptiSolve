// Adds print and CSV saving to the Android app (runs automatically after "cap copy/sync")
const fs = require('fs');
const file = 'android/app/src/main/java/com/omonovalearning/optisolve/MainActivity.java';
if (fs.existsSync(file)) fs.writeFileSync(file, `package com.omonovalearning.optisolve;

import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getBridge().getWebView().addJavascriptInterface(new Native(), "Native");
    }

    public class Native {
        @JavascriptInterface
        public void print() {
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                pm.print("OptiSolve", getBridge().getWebView().createPrintDocumentAdapter("OptiSolve"),
                        new PrintAttributes.Builder().build());
            });
        }

        @JavascriptInterface
        public void saveCsv(String text) {
            String name = "optisolve-" + System.currentTimeMillis() + ".csv";
            String message;
            try {
                OutputStream out;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, "text/csv");
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    out = getContentResolver().openOutputStream(uri);
                    message = "Download/" + name;
                } else {
                    File f = new File(getExternalFilesDir(null), name);
                    out = new FileOutputStream(f);
                    message = f.getAbsolutePath();
                }
                out.write(text.getBytes("UTF-8"));
                out.close();
            } catch (Exception e) {
                message = "CSV error: " + e.getMessage();
            }
            final String m = message;
            runOnUiThread(() -> Toast.makeText(MainActivity.this, m, Toast.LENGTH_LONG).show());
        }
    }
}
`);
