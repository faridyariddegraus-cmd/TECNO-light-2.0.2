plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
android {
    namespace = "br.tecno.light.android"
    compileSdk = 35
    defaultConfig {
        applicationId = "br.tecno.light.android"
        minSdk = 26
        targetSdk = 35
        versionCode = 21
        versionName = "2.1-dev"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
dependencies {
    testImplementation("junit:junit:4.13.2")
}
