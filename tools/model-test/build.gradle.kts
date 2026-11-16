plugins {
    kotlin("jvm") version "2.4.0"
    application
}
repositories { google(); mavenCentral() }
dependencies {
    implementation("com.google.ai.edge.litertlm:litertlm-jvm:0.19.1")
}

application { mainClass.set("MainKt") }
