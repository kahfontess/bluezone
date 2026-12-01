plugins { id("com.android.application") }
android {
    namespace = "br.com.bluezone.fiscal"
    compileSdk = 36
    defaultConfig {
        applicationId = "br.com.bluezone.fiscal.local"
        minSdk = 24
        targetSdk = 36
        versionCode = 2
        versionName = "2.0-local"
        testInstrumentationRunner = "android.test.InstrumentationTestRunner"
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
kotlin { compilerOptions { jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17 } }
dependencies { testImplementation("junit:junit:4.13.2") }
