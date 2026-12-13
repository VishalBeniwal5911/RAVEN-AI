
package com.raven.backend;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.*;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Map;

@RestController
@RequestMapping("/api/detection")
public class DetectionController {

    private final RestTemplate restTemplate = new RestTemplate();
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${AI_SERVICE_URL}")
    private String pythonBaseUrl;

    @Value("${HF_TOKEN:}")
    private String hfToken;

    @GetMapping("/health")
    public String health() {
        return "RAVEN-AI Java backend is running!";
    }

    // Pothole detection
    @PostMapping(
        value = "/detect",
        consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public ResponseEntity<String> detectPotholes(
            @RequestParam("file") MultipartFile file
    ) throws IOException {

        return forwardToGradio(file, "detect_potholes");
    }

    // Traffic violation detection
    @PostMapping(
        value = "/detect/traffic",
        consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public ResponseEntity<String> detectTraffic(
            @RequestParam("file") MultipartFile file
    ) throws IOException {

        return forwardToGradio(file, "detect_traffic_violations");
    }

    // Common Gradio forwarding method
    private ResponseEntity<String> forwardToGradio(
            MultipartFile file,
            String endpoint
    ) throws IOException {

        if (file == null || file.isEmpty()) {
            return ResponseEntity.badRequest()
                    .body("{\"error\":\"Please upload an image\"}");
        }

        if (hfToken == null || hfToken.isBlank()) {
            throw new IllegalStateException(
                    "Hugging Face token is not configured"
            );
        }

        // 1. Upload image to Hugging Face

        ByteArrayResource imageResource =
                new ByteArrayResource(file.getBytes()) {

                    @Override
                    public String getFilename() {
                        return file.getOriginalFilename() != null
                                ? file.getOriginalFilename()
                                : "image.jpg";
                    }
                };

        HttpHeaders partHeaders = new HttpHeaders();

        partHeaders.setContentType(
                MediaType.parseMediaType(
                        file.getContentType() != null
                                ? file.getContentType()
                                : MediaType.APPLICATION_OCTET_STREAM_VALUE
                )
        );

        HttpEntity<ByteArrayResource> imagePart =
                new HttpEntity<>(imageResource, partHeaders);

        MultiValueMap<String, Object> uploadBody =
                new LinkedMultiValueMap<>();

        uploadBody.add("files", imagePart);

        HttpHeaders uploadHeaders = new HttpHeaders();
        uploadHeaders.setContentType(MediaType.MULTIPART_FORM_DATA);
        uploadHeaders.set("X-HF-Authorization", "Bearer " + hfToken);

        ResponseEntity<String> uploadResponse =
                restTemplate.postForEntity(
                        pythonBaseUrl + "/gradio_api/upload",
                        new HttpEntity<>(uploadBody, uploadHeaders),
                        String.class
                );

        JsonNode uploadedFiles =
                objectMapper.readTree(uploadResponse.getBody());

        if (!uploadedFiles.isArray() || uploadedFiles.isEmpty()) {
            throw new IllegalStateException(
                    "Hugging Face image upload failed"
            );
        }

        String uploadedPath = uploadedFiles.get(0).asText();

        // 2. Prepare Gradio FileData

        Map<String, Object> fileData = Map.of(
                "path", uploadedPath,
                "url", "",
                "size", file.getSize(),
                "orig_name", file.getOriginalFilename() != null
                        ? file.getOriginalFilename()
                        : "image.jpg",
                "mime_type", file.getContentType() != null
                        ? file.getContentType()
                        : "image/jpeg",
                "is_stream", false,
                "meta", Map.of("_type", "gradio.FileData")
        );

        Map<String, Object> requestData =
                Map.of("data", new Object[]{fileData});

        HttpHeaders jsonHeaders = new HttpHeaders();
        jsonHeaders.setContentType(MediaType.APPLICATION_JSON);
        jsonHeaders.set("X-HF-Authorization", "Bearer " + hfToken);

        // 3. Submit inference request

        ResponseEntity<String> queueResponse =
                restTemplate.postForEntity(
                        pythonBaseUrl + "/gradio_api/call/" + endpoint,
                        new HttpEntity<>(requestData, jsonHeaders),
                        String.class
                );

        JsonNode queueJson =
                objectMapper.readTree(queueResponse.getBody());

        String eventId = queueJson.path("event_id").asText();

        if (eventId.isBlank()) {
            throw new IllegalStateException(
                    "Hugging Face did not return an event ID"
            );
        }

        // 4. Retrieve inference result using SSE

        HttpHeaders resultHeaders = new HttpHeaders();
        resultHeaders.set("X-HF-Authorization", "Bearer " + hfToken);

        ResponseEntity<String> resultResponse =
                restTemplate.exchange(
                        pythonBaseUrl + "/gradio_api/call/"
                                + endpoint + "/" + eventId,
                        HttpMethod.GET,
                        new HttpEntity<>(resultHeaders),
                        String.class
                );

        String sseBody = resultResponse.getBody();

        if (sseBody == null) {
            throw new IllegalStateException(
                    "Empty response from Hugging Face"
            );
        }

        // 5. Extract inference result

        String[] events = sseBody.split("\\R\\R");

        for (String event : events) {

            if (event.contains("event: error")) {
                throw new IllegalStateException(
                        "Hugging Face inference error: " + event
                );
            }

            if (!event.contains("event: complete")) {
                continue;
            }

            for (String line : event.split("\\R")) {

                if (line.startsWith("data:")) {

                    JsonNode data = objectMapper.readTree(
                            line.substring(5).trim()
                    );

                    if (data.isArray() && !data.isEmpty()) {

                        String resultJson = data.get(0).asText();

                        return ResponseEntity.ok()
                                .contentType(MediaType.APPLICATION_JSON)
                                .body(resultJson);
                    }
                }
            }
        }

        throw new IllegalStateException(
                "Inference completed without detection data"
        );
    }
}
