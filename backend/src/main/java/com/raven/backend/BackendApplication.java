package com.raven.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class BackendApplication {

    public static void main(String[] args) {

        String mongoUri = System.getenv("MONGODB_URI");
        String springMongoUri = System.getenv("SPRING_DATA_MONGODB_URI");

        System.out.println("========== RAVEN CONFIG CHECK ==========");
        System.out.println("MONGODB_URI present: "
                + (mongoUri != null && !mongoUri.isBlank()));

        System.out.println("SPRING_DATA_MONGODB_URI present: "
                + (springMongoUri != null && !springMongoUri.isBlank()));

        System.out.println("=========================================");

        SpringApplication.run(BackendApplication.class, args);
    }
}