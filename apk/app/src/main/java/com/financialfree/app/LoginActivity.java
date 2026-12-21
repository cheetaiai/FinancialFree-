package com.financialfree.app;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.Patterns;
import android.view.View;
import android.widget.CheckBox;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.tasks.Task;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.textfield.TextInputEditText;
import com.google.android.material.textfield.TextInputLayout;
import com.google.firebase.auth.AuthCredential;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.auth.GoogleAuthProvider;
import com.google.firebase.auth.UserProfileChangeRequest;
import com.google.firebase.firestore.FirebaseFirestore;
import java.util.HashMap;
import java.util.Map;

public class LoginActivity extends AppCompatActivity {

    private FirebaseAuth firebaseAuth;
    private GoogleSignInClient googleSignInClient;
    private boolean isRegisterMode = false;

    private TextView authSubtitle;
    private TextView authErrorText;
    private TextInputLayout nameLayout;
    private TextInputLayout confirmPasswordLayout;
    private TextInputEditText inputName;
    private TextInputEditText inputEmail;
    private TextInputEditText inputPassword;
    private TextInputEditText inputConfirmPassword;
    private CheckBox checkboxTerms;
    private TextView btnForgotPassword;
    private ProgressBar authProgress;
    private MaterialButton tabSignIn;
    private MaterialButton tabSignUp;
    private MaterialButton btnSubmitAuth;
    private MaterialButton btnGoogleSignIn;

    private final ActivityResultLauncher<Intent> googleSignInLauncher =
        registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
                setLoading(false);
                showError("Google Sign-In was cancelled.");
                return;
            }
            Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(result.getData());
            try {
                GoogleSignInAccount account = task.getResult(ApiException.class);
                if (account == null || TextUtils.isEmpty(account.getIdToken())) {
                    setLoading(false);
                    showError("Could not obtain Google ID token.");
                    return;
                }
                AuthCredential credential = GoogleAuthProvider.getCredential(account.getIdToken(), null);
                firebaseAuth.signInWithCredential(credential).addOnCompleteListener(this, authTask -> {
                    setLoading(false);
                    if (authTask.isSuccessful()) {
                        FirebaseUser user = firebaseAuth.getCurrentUser();
                        if (user != null) {
                            syncUserProfile(user, user.getDisplayName());
                        }
                        proceedToMain();
                    } else {
                        String msg = authTask.getException() != null ? authTask.getException().getMessage() : "Google sign-in failed.";
                        showError(msg);
                    }
                });
            } catch (ApiException e) {
                setLoading(false);
                showError("Google Sign-In error (" + e.getStatusCode() + "). Verify SHA-1/SHA-256 in Firebase Console.");
            }
        });

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_login);

        firebaseAuth = FirebaseAuth.getInstance();
        if (firebaseAuth.getCurrentUser() != null) {
            proceedToMain();
            return;
        }

        authSubtitle = findViewById(R.id.authSubtitle);
        authErrorText = findViewById(R.id.authErrorText);
        nameLayout = findViewById(R.id.nameLayout);
        confirmPasswordLayout = findViewById(R.id.confirmPasswordLayout);
        inputName = findViewById(R.id.inputName);
        inputEmail = findViewById(R.id.inputEmail);
        inputPassword = findViewById(R.id.inputPassword);
        inputConfirmPassword = findViewById(R.id.inputConfirmPassword);
        checkboxTerms = findViewById(R.id.checkboxTerms);
        btnForgotPassword = findViewById(R.id.btnForgotPassword);
        authProgress = findViewById(R.id.authProgress);
        tabSignIn = findViewById(R.id.tabSignIn);
        tabSignUp = findViewById(R.id.tabSignUp);
        btnSubmitAuth = findViewById(R.id.btnSubmitAuth);
        btnGoogleSignIn = findViewById(R.id.btnGoogleSignIn);

        configureGoogleClient();

        tabSignIn.setOnClickListener(v -> setMode(false));
        tabSignUp.setOnClickListener(v -> setMode(true));
        btnSubmitAuth.setOnClickListener(v -> handleSubmit());
        btnGoogleSignIn.setOnClickListener(v -> handleGoogleSignIn());
        btnForgotPassword.setOnClickListener(v -> handleForgotPassword());

        setMode(false);
    }

    private void configureGoogleClient() {
        int resId = getResources().getIdentifier("default_web_client_id", "string", getPackageName());
        if (resId == 0) {
            googleSignInClient = null;
            return;
        }
        String webClientId = getString(resId);
        if (TextUtils.isEmpty(webClientId)) {
            googleSignInClient = null;
            return;
        }
        GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestIdToken(webClientId)
            .requestEmail()
            .build();
        googleSignInClient = GoogleSignIn.getClient(this, gso);
    }

    private void setMode(boolean register) {
        isRegisterMode = register;
        clearError();
        authSubtitle.setText(getString(register ? R.string.sign_up_title : R.string.sign_in_title));
        nameLayout.setVisibility(register ? View.VISIBLE : View.GONE);
        confirmPasswordLayout.setVisibility(register ? View.VISIBLE : View.GONE);
        checkboxTerms.setVisibility(register ? View.VISIBLE : View.GONE);
        btnForgotPassword.setVisibility(register ? View.GONE : View.VISIBLE);
        btnSubmitAuth.setText(register ? "Create Account" : "Sign In");
        tabSignIn.setTextColor(ContextCompat.getColor(this, register ? android.R.color.darker_gray : android.R.color.white));
        tabSignUp.setTextColor(ContextCompat.getColor(this, register ? android.R.color.white : android.R.color.darker_gray));
    }

    private void handleSubmit() {
        clearError();
        String email = getText(inputEmail).trim();
        String password = getText(inputPassword);

        if (TextUtils.isEmpty(email) || !Patterns.EMAIL_ADDRESS.matcher(email).matches()) {
            showError("Please enter a valid email address.");
            return;
        }
        if (password.length() < 6) {
            showError("Password must be at least 6 characters long.");
            return;
        }

        if (isRegisterMode) {
            String name = getText(inputName).trim();
            String confirmPassword = getText(inputConfirmPassword);
            if (TextUtils.isEmpty(name)) {
                showError("Please enter your full name.");
                return;
            }
            if (!password.equals(confirmPassword)) {
                showError("Passwords do not match.");
                return;
            }
            if (!checkboxTerms.isChecked()) {
                showError("Please accept the Terms & Conditions and Privacy Policy.");
                return;
            }
            setLoading(true);
            firebaseAuth.createUserWithEmailAndPassword(email, password).addOnCompleteListener(this, task -> {
                if (task.isSuccessful()) {
                    FirebaseUser user = firebaseAuth.getCurrentUser();
                    if (user != null) {
                        UserProfileChangeRequest profile = new UserProfileChangeRequest.Builder()
                            .setDisplayName(name)
                            .build();
                        user.updateProfile(profile);
                        user.sendEmailVerification();
                        syncUserProfile(user, name);
                    }
                    setLoading(false);
                    Toast.makeText(this, "Account created! Verification email sent.", Toast.LENGTH_SHORT).show();
                    proceedToMain();
                } else {
                    setLoading(false);
                    String msg = task.getException() != null ? task.getException().getMessage() : "Registration failed.";
                    showError(msg);
                }
            });
        } else {
            setLoading(true);
            firebaseAuth.signInWithEmailAndPassword(email, password).addOnCompleteListener(this, task -> {
                setLoading(false);
                if (task.isSuccessful()) {
                    proceedToMain();
                } else {
                    String msg = task.getException() != null ? task.getException().getMessage() : "Invalid email or password.";
                    showError(msg);
                }
            });
        }
    }

    private void handleForgotPassword() {
        clearError();
        String email = getText(inputEmail).trim();
        if (TextUtils.isEmpty(email) || !Patterns.EMAIL_ADDRESS.matcher(email).matches()) {
            showError("Enter your email address above, then tap Forgot Password.");
            return;
        }
        setLoading(true);
        firebaseAuth.sendPasswordResetEmail(email).addOnCompleteListener(this, task -> {
            setLoading(false);
            if (task.isSuccessful()) {
                Toast.makeText(this, "Password reset email sent to " + email, Toast.LENGTH_LONG).show();
            } else {
                String msg = task.getException() != null ? task.getException().getMessage() : "Could not send reset email.";
                showError(msg);
            }
        });
    }

    private void handleGoogleSignIn() {
        clearError();
        if (googleSignInClient == null) {
            showError(getString(R.string.google_sign_in_unconfigured));
            return;
        }
        setLoading(true);
        googleSignInLauncher.launch(googleSignInClient.getSignInIntent());
    }

    private void syncUserProfile(FirebaseUser user, String name) {
        try {
            com.google.firebase.firestore.DocumentReference docRef = FirebaseFirestore.getInstance()
                .collection("users")
                .document(user.getUid());
            docRef.get()
                .addOnSuccessListener(snapshot -> {
                    Map<String, Object> data = new HashMap<>();
                    data.put("email", user.getEmail() != null ? user.getEmail() : "");
                    if (!TextUtils.isEmpty(name)) {
                        data.put("name", name);
                    }
                    data.put("updated_at", System.currentTimeMillis());
                    if (snapshot == null || !snapshot.exists()) {
                        data.put("role", "user");
                    }
                    docRef.set(data, com.google.firebase.firestore.SetOptions.merge())
                        .addOnFailureListener(e -> android.util.Log.w("LoginActivity", "Profile merge failed", e));
                })
                .addOnFailureListener(e -> android.util.Log.w("LoginActivity", "Profile lookup failed", e));
        } catch (Exception e) {
            android.util.Log.e("LoginActivity", "Unexpected error syncing user profile", e);
        }
    }

    private void proceedToMain() {
        Intent intent = new Intent(this, MainActivity.class);
        if (getIntent() != null && getIntent().getStringExtra("destination_url") != null) {
            intent.putExtra("destination_url", getIntent().getStringExtra("destination_url"));
        }
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        startActivity(intent);
        finish();
    }

    private void setLoading(boolean loading) {
        authProgress.setVisibility(loading ? View.VISIBLE : View.GONE);
        btnSubmitAuth.setEnabled(!loading);
        btnGoogleSignIn.setEnabled(!loading);
    }

    private void showError(String message) {
        authErrorText.setText(message);
        authErrorText.setVisibility(View.VISIBLE);
    }

    private void clearError() {
        authErrorText.setVisibility(View.GONE);
    }

    private String getText(TextInputEditText field) {
        return field.getText() != null ? field.getText().toString() : "";
    }
}
