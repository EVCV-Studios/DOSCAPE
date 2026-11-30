package com.evcvstudios.doscape;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Our own plugins (Capacitor finds the npm ones by itself). Register before super.onCreate.
        registerPlugin(StoreBillingPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
