
package com.raven.backend;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.nio.file.Paths;

@Configuration
public class WebConfig {

    @Bean
    public WebMvcConfigurer corsConfigurer() {
        return new WebMvcConfigurer() {

            @Override
            public void addCorsMappings(CorsRegistry registry) {
                registry.addMapping("/**")
                .allowedOrigins(
                    "http://localhost:5500",
                    "http://127.0.0.1:5500",
                    "http://192.168.1.38:5500",
                    "http://10.21.129.15:5500",
                    "http://10.21.133.158:5500",
                    "https://raven-ai-frontend-j14z.onrender.com"
                    )
                    .allowedMethods(
                        "GET", "POST", "PUT", "DELETE", "OPTIONS"
                    )
                    .allowedHeaders("*");
            }

            @Override
            public void addResourceHandlers(
                    ResourceHandlerRegistry registry) {

                String uploadPath = Paths.get("uploads")
                    .toAbsolutePath()
                    .normalize()
                    .toUri()
                    .toString();

                registry.addResourceHandler("/uploads/**")
                    .addResourceLocations(uploadPath);
            }
        };
    }
}
