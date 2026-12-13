
package com.raven.backend;

import com.raven.backend.repository.PotholeReportRepository;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/reports")

public class ReportController {

    private final PotholeReportRepository reportRepository;

    private final Path uploadDirectory =
            Paths.get("uploads").toAbsolutePath().normalize();

    public ReportController(PotholeReportRepository reportRepository) {
        this.reportRepository = reportRepository;
    }

    // ========================================
    // 1. UPLOAD IMAGE
    // ========================================

    @PostMapping(
            value = "/upload-image",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public Map<String, String> uploadImage(
            @RequestParam("file") MultipartFile file) {

        try {
            if (file.isEmpty()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Please select an image"
                );
            }

            String contentType = file.getContentType();

            if (contentType == null ||
                    !List.of(
                            "image/jpeg",
                            "image/png",
                            "image/webp"
                    ).contains(contentType)) {

                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Only JPG, PNG and WEBP images are allowed"
                );
            }

            Files.createDirectories(uploadDirectory);

            String originalName = file.getOriginalFilename();
            String extension = ".jpg";

            if (originalName != null && originalName.contains(".")) {
                extension = originalName.substring(
                        originalName.lastIndexOf(".")
                ).toLowerCase();
            }

            String savedFileName = UUID.randomUUID() + extension;

            Path destination = uploadDirectory
                    .resolve(savedFileName)
                    .normalize();

            if (!destination.startsWith(uploadDirectory)) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Invalid filename"
                );
            }

            file.transferTo(destination);

            String imageUrl = "http://localhost:8081/uploads/"
                    + savedFileName;

            return Map.of("imageUrl", imageUrl);

        } catch (IOException e) {
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "Image upload failed",
                    e
            );
        }
    }

    // ========================================
    // 2. CREATE REPORT
    // ========================================

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PotholeReport createReport(
            @RequestBody PotholeReport report) {

        report.setId(null);
        report.setReportedAt(java.time.Instant.now());

        return reportRepository.save(report);
    }

    // ========================================
    // 3. GET ALL REPORTS
    // ========================================

    @GetMapping
    public List<PotholeReport> getAllReports() {
        return reportRepository.findAll();
    }

    // ========================================
    // 4. GET REPORT BY ID
    // ========================================

    @GetMapping("/{id}")
    public ResponseEntity<PotholeReport> getReportById(
            @PathVariable String id) {

        return reportRepository.findById(id)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    // ========================================
    // 5. DELETE REPORT
    // ========================================

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteReport(
            @PathVariable String id) {

        PotholeReport report = reportRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Report not found"
                ));

        // Delete associated image from uploads folder
        String imageUrl = report.getImageUrl();

        if (imageUrl != null && !imageUrl.isBlank()) {
            try {
                String fileName = imageUrl.substring(
                        imageUrl.lastIndexOf("/") + 1
                );

                Path imagePath = uploadDirectory
                        .resolve(fileName)
                        .normalize();

                if (imagePath.startsWith(uploadDirectory)) {
                    Files.deleteIfExists(imagePath);
                }

            } catch (IOException e) {
                throw new ResponseStatusException(
                        HttpStatus.INTERNAL_SERVER_ERROR,
                        "Could not delete report image",
                        e
                );
            }
        }

        // Delete report from MongoDB
        reportRepository.delete(report);

        return ResponseEntity.noContent().build();
    }
}
