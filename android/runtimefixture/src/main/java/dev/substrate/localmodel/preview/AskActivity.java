package dev.substrate.localmodel.preview;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.*;
public final class AskActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);
        TextView notice=new TextView(this); notice.setText("TEST FIXTURE ONLY · no model inference"); root.addView(notice);
        TextView prompt=new TextView(this);prompt.setText(getIntent().getStringExtra("prompt"));root.addView(prompt);
        Button reply=new Button(this);reply.setAllCaps(false);reply.setText("Return fixture answer");
        reply.setOnClickListener(v->{setResult(RESULT_OK,new Intent().putExtra("answer","Fixture response only"));finish();});root.addView(reply);
        setContentView(root);
    }
}