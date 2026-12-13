
package com.raven.backend.repository;

import com.raven.backend.PotholeReport;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface PotholeReportRepository
        extends MongoRepository<PotholeReport, String> {
}
