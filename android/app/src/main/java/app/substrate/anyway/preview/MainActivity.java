package app.substrate.anyway.preview;

import android.app.*;
import android.content.*;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputFilter;
import android.util.AtomicFile;
import android.view.*;
import android.widget.*;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

public class MainActivity extends Activity {
    static final String NEW_SCRATCH = "app.substrate.anyway.preview.NEW_SCRATCH";
    static final int MAX_TEXT = 65536, MAX_DOCS = 200, MAX_BYTES = 524288;
    private EditText title, editor;
    private TextView status;
    private String id, savedTitle = "", savedText = "";
    private File dir;
    private boolean dirty() { return !title.getText().toString().equals(savedTitle) || !editor.getText().toString().equals(savedText); }
    private int dp(int val) { return (int)(val * getResources().getDisplayMetrics().density + .5f); }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        dir = new File(getFilesDir(),"scratch");
        if (!dir.isDirectory() && !dir.mkdir()) { finish(); return; }
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(dp(16),dp(16),dp(16),dp(12));
        root.setBackgroundColor(0xfff7f5f0);
        TextView heading = new TextView(this); heading.setText("Anyway Scratch"); heading.setTextColor(0xff24342f); heading.setTextSize(27); heading.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(heading);
        status = new TextView(this); status.setText("Local documents · No cloud or AI"); root.addView(status);
        LinearLayout bar = new LinearLayout(this); bar.setOrientation(LinearLayout.HORIZONTAL);
        button(bar,"New",()->confirmLeave(this::newDraft)); button(bar,"Open",this::openPicker); button(bar,"Save",this::save);
        root.addView(bar);
        title = new EditText(this); title.setId(R.id.document_title); title.setHint("Document title"); title.setContentDescription("Document title"); title.setSingleLine(true); title.setFilters(new InputFilter[]{new InputFilter.LengthFilter(64)}); root.addView(title);
        editor = new EditText(this); editor.setId(R.id.code_or_text); editor.setContentDescription("Code or text"); editor.setHint("Write code or text here…"); editor.setGravity(Gravity.TOP|Gravity.START); editor.setTypeface(Typeface.MONOSPACE); editor.setTextSize(15);
        editor.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE | android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        editor.setFilters(new InputFilter[]{new InputFilter.LengthFilter(MAX_TEXT)});
        root.addView(editor,new LinearLayout.LayoutParams(-1,0,1));
        TextView footer = new TextView(this); footer.setText("App-private storage. Save before leaving. No desktop sync."); footer.setTextSize(12); root.addView(footer);
        setContentView(root);
        if (state != null) {
            String restoredId = state.getString("id");
            id = validId(restoredId) ? restoredId : null;
            savedTitle = state.getString("savedTitle",""); savedText = state.getString("savedText","");
            title.setText(state.getString("title","")); editor.setText(state.getString("text",""));
            status.setText("Restored editor session");
        } else newDraft();
        title.clearFocus();
        root.setFocusableInTouchMode(true); root.requestFocus();
    }
    private void button(LinearLayout bar,String label,Runnable action) {
        Button button = new Button(this); button.setText(label); button.setAllCaps(false);
        bar.addView(button,new LinearLayout.LayoutParams(0,-2,1)); button.setOnClickListener(view->action.run());
    }
    private void newDraft() {
        id=null; savedTitle=""; savedText=""; title.setText(""); editor.setText(""); status.setText("New scratch · Save to keep it");
    }
    @Override public void onNewIntent(Intent intent) {
        super.onNewIntent(intent); setIntent(intent);
        if (NEW_SCRATCH.equals(intent.getAction())) confirmLeave(this::newDraft);
    }
    private void confirmLeave(Runnable action) {
        if (!dirty()) { action.run(); return; }
        new AlertDialog.Builder(this).setTitle("Unsaved changes").setMessage("Keep editing and save, or discard this unsaved buffer?")
            .setNegativeButton("Keep editing",null).setPositiveButton("Discard",(a,b)->action.run()).show();
    }
    @Override public void onBackPressed() { confirmLeave(()->super.onBackPressed()); }
    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state); state.putString("id",id);state.putString("savedTitle",savedTitle); state.putString("savedText",savedText);
        state.putString("title",title.getText().toString()); state.putString("text",editor.getText().toString());
    }
    private static boolean validId(String value) { return value != null && value.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"); }
    private AtomicFile file(String value) { if(!validId(value)) throw new IllegalArgumentException("Invalid document identity"); return new AtomicFile(new File(dir,value+".json")); }
    private JSONObject read(String value) throws Exception {
        try(FileInputStream input=file(value).openRead()) {
            ByteArrayOutputStream bytes=new ByteArrayOutputStream(); byte[] buf=new byte[4096]; int count;
            while((count=input.read(buf))>=0) { if(bytes.size()+count>MAX_BYTES) throw new IOException("Document limit"); bytes.write(buf,0,count); }
            JSONObject obj=new JSONObject(bytes.toString(StandardCharsets.UTF_8.name()));
            if(obj.getString("title").length()>64||obj.getString("text").length()>MAX_TEXT) throw new IOException("Document limit");
            return obj;
        }
    }
    private String[] names() {
        String[] found = dir.list((d,n)->n.endsWith(".json")&&validId(n.substring(0,n.length()-5)));
        if (found==null) return new String[0]; Arrays.sort(found); return found;
    }
    private void save() {
        String name=title.getText().toString().trim(), text=editor.getText().toString();
        if(name.isEmpty()) { status.setText("Enter a document title before saving.");return; }
        if(id!=null&&!dirty()) { status.setText("Already saved"); return; }
        try {
            if(id!=null) {
                JSONObject last=read(id);
                if(!last.getString("title").equals(savedTitle)||!last.getString("text").equals(savedText)) throw new IOException("Changed since opened");
            } else if(names().length>=MAX_DOCS) throw new IOException("Document limit");
            String next=id==null?UUID.randomUUID().toString():id;
            byte[] bytes=new JSONObject().put("title",name).put("text",text).toString().getBytes(StandardCharsets.UTF_8);
            if(bytes.length>MAX_BYTES) throw new IOException("Document limit");
            AtomicFile target=file(next); FileOutputStream stream=null;
            try { stream=target.startWrite(); stream.write(bytes); target.finishWrite(stream); }
            catch(Exception e) { if(stream!=null)target.failWrite(stream); throw e; }
            id=next; savedTitle=name; savedText=text; title.setText(name); status.setText("Saved locally");
        } catch(Exception e) { status.setText("Save blocked · Text remains in editor"); }
    }
    private void openPicker() {
        confirmLeave(()->{
            ArrayList<String> ids=new ArrayList<>(), labels=new ArrayList<>();
            for(String filename:names()) {
                if(ids.size()>=MAX_DOCS) break;
                String candidate=filename.substring(0,filename.length()-5);
                try {JSONObject obj=read(candidate);ids.add(candidate);labels.add(obj.getString("title")+" · "+candidate.substring(0,8));}catch(Exception ignored){}
            }
            if(ids.isEmpty()){status.setText("No saved documents");return;}
            new AlertDialog.Builder(this).setTitle("Open local scratch").setItems(labels.toArray(new String[0]),(dialog,which)->{
                try {String next=ids.get(which);JSONObject obj=read(next);id=next;savedTitle=obj.getString("title");savedText=obj.getString("text");
                    title.setText(savedTitle);editor.setText(savedText);status.setText("Opened local document");}
                catch(Exception e){status.setText("Document could not be opened");}
            }).setNegativeButton("Cancel",null).show();
        });
    }
}
